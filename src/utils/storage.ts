import { Readable } from 'node:stream';
import {
  CreateBucketCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, NoSuchKey, NotFound,
  PutBucketCorsCommand, PutObjectCommand, S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env.js';

/**
 * Private file storage: Cloudflare R2 in production, a small S3 server in Docker for development.
 * Files go straight between the browser and the storage, with links that work for a short time.
 */
const client = new S3Client({
  endpoint: env.STORAGE_ENDPOINT,
  region: 'auto',
  forcePathStyle: true,
  credentials: { accessKeyId: env.STORAGE_ACCESS_KEY_ID, secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY },
  // Otherwise the SDK signs a checksum of an empty file into the upload link.
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
});
const Bucket = env.STORAGE_BUCKET;

const UPLOAD_SECONDS = 10 * 60;
const DOWNLOAD_SECONDS = 60;

export interface StoredFile {
  key: string;
  contentType: string;
  fileName: string;
  size: number;
}

/** The plain name is for old browsers. The second one carries Bangla. */
function disposition(kind: 'inline' | 'attachment', fileName: string): string {
  const plain = fileName.replace(/[^\w. -]/g, '_');
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${kind}; filename="${plain}"; filename*=UTF-8''${encoded}`;
}

export interface UploadLink {
  url: string;
  /** Must be sent exactly like this, because they are part of the signature. */
  headers: Record<string, string>;
}

/** Accepts one file of exactly this size and type, once. The storage refuses anything else. */
export async function uploadLink({ key, contentType, fileName, size }: StoredFile): Promise<UploadLink> {
  const headers = {
    'content-type': contentType,
    'content-disposition': disposition('inline', fileName),
    'if-none-match': '*',
  };
  const command = new PutObjectCommand({
    Bucket,
    Key: key,
    ContentLength: size,
    ContentType: contentType,
    ContentDisposition: headers['content-disposition'],
    IfNoneMatch: '*',
  });
  const names = Object.keys(headers);
  const url = await getSignedUrl(client, command, {
    expiresIn: UPLOAD_SECONDS,
    signableHeaders: new Set(['host', 'content-length', ...names]),
    unhoistableHeaders: new Set(names),
  });
  return { url, headers };
}

export function downloadLink({ key, contentType, fileName }: Omit<StoredFile, 'size'>, inline: boolean): Promise<string> {
  const command = new GetObjectCommand({
    Bucket,
    Key: key,
    ResponseContentType: contentType,
    ResponseContentDisposition: disposition(inline ? 'inline' : 'attachment', fileName),
    ResponseCacheControl: 'private, no-store',
  });
  return getSignedUrl(client, command, { expiresIn: DOWNLOAD_SECONDS });
}

/** Undefined when nothing was uploaded. */
export async function storedSize(key: string): Promise<number | undefined> {
  try {
    return (await client.send(new HeadObjectCommand({ Bucket, Key: key }))).ContentLength;
  } catch (error) {
    if (error instanceof NotFound) return undefined;
    throw error;
  }
}

/** Part of a file. `range` is an HTTP range, such as "bytes=0-1023" or "bytes=-1024". */
export async function readPart(key: string, range: string): Promise<Buffer> {
  const { Body } = await client.send(new GetObjectCommand({ Bucket, Key: key, Range: range }));
  return Buffer.from((await Body?.transformToByteArray()) ?? []);
}

/** The whole file as a stream. Undefined when it is not there. */
export async function openFile(key: string, signal: AbortSignal): Promise<Readable | undefined> {
  try {
    const { Body } = await client.send(new GetObjectCommand({ Bucket, Key: key }), { abortSignal: signal });
    if (!(Body instanceof Readable)) throw new Error('The storage sent no stream');
    return Body;
  } catch (error) {
    if (error instanceof NoSuchKey) return undefined;
    throw error;
  }
}

/** Removes every file whose key starts like this, also uploads that were never finished. Returns how many. */
export async function removeFolder(prefix: string): Promise<number> {
  if (!prefix.endsWith('/')) throw new Error('A folder ends with a slash');
  let removed = 0;
  for (;;) {
    // Always the first page, because the files of the last one are gone.
    const { Contents = [] } = await client.send(new ListObjectsV2Command({ Bucket, Prefix: prefix, MaxKeys: 100 }));
    if (Contents.length === 0) return removed;
    await Promise.all(Contents.map(({ Key }) => removeFile(Key!)));
    removed += Contents.length;
  }
}

export async function removeFile(key: string): Promise<void> {
  await client.send(new DeleteObjectCommand({ Bucket, Key: key }));
}

/** Creates the bucket when it is missing, and lets our website upload to it. Needs an admin key. */
export async function prepareBucket(): Promise<void> {
  try {
    await client.send(new CreateBucketCommand({ Bucket }));
  } catch (error) {
    if (!(error instanceof Error) || !['BucketAlreadyOwnedByYou', 'BucketAlreadyExists'].includes(error.name)) throw error;
  }
  const rule = {
    AllowedOrigins: env.CORS_ORIGINS,
    AllowedMethods: ['PUT'],
    AllowedHeaders: ['content-type', 'content-disposition', 'if-none-match'],
    MaxAgeSeconds: 3600,
  };
  await client.send(new PutBucketCorsCommand({ Bucket, CORSConfiguration: { CORSRules: [rule] } }));
}
