import { readPart } from '../../utils/storage.js';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  doc: 'application/msword',
  docx: DOCX,
};

/** Types that a browser shows by itself. The others are always downloaded. */
export const canPreview = (contentType: string): boolean =>
  contentType === 'application/pdf' || contentType.startsWith('image/');

/** Undefined for a type we do not accept. The type that the browser claims is not used. */
export const contentTypeOf = (fileName: string): string | undefined =>
  CONTENT_TYPES[/\.([a-z]+)$/i.exec(fileName)?.[1]?.toLowerCase() ?? ''];

const startsWith = (content: Buffer, ...bytes: number[]) => content.subarray(0, bytes.length).equals(Buffer.from(bytes));

/** Looks inside the uploaded file, because anyone can give a program the name "order.pdf". */
export async function matchesType(key: string, contentType: string): Promise<boolean> {
  const start = await readPart(key, 'bytes=0-1023');
  switch (contentType) {
    case 'application/pdf':
      // Some scanners write a few bytes before the header, and PDF readers accept that.
      return start.includes('%PDF-');
    case 'image/jpeg':
      return startsWith(start, 0xff, 0xd8, 0xff);
    case 'image/png':
      return startsWith(start, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case 'application/msword':
      return startsWith(start, 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
    case DOCX:
      // A .docx is a ZIP file. The names of its parts are listed at the end.
      return startsWith(start, 0x50, 0x4b, 0x03, 0x04) && (await readPart(key, 'bytes=-65536')).includes('word/');
    default:
      return false;
  }
}
