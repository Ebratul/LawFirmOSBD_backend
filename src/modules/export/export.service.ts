import type { Writable } from 'node:stream';
import { finished, pipeline } from 'node:stream/promises';
import yazl from 'yazl';
import { withFirm } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../utils/app-error.js';
import type { AuthContext } from '../../utils/request-context.js';
import { openFile } from '../../utils/storage.js';
import { recordActivity } from '../activity/activity.service.js';
import { checkPassword } from '../auth/auth.service.js';
import { documentKey } from '../document/document.service.js';
import { listFiles, numberRows, type ExportFile } from './export.files.js';

const findFiles = (firmId: string): Promise<ExportFile[]> =>
  withFirm(firmId, async (tx) => listFiles(tx, firmId, await numberRows(tx, firmId)));

/** Asks for the password, because this is the whole chamber at once, and tells what there is to download. */
export async function startExport({ firmId, userId }: AuthContext, password: string) {
  await checkPassword(userId, password);
  const parts: { files: number; bytes: number }[] = [];
  for (const { part, size } of await findFiles(firmId)) {
    const total = (parts[part - 1] ??= { files: 0, bytes: 0 });
    total.files += 1;
    total.bytes += size;
  }
  await withFirm(firmId, (tx) =>
    recordActivity(tx, { firmId, actorId: userId, action: 'firm.exported', entityType: 'firm', entityId: firmId }),
  );
  return { documents: parts.map((part, index) => ({ part: index + 1, ...part })) };
}

export async function findPart(firmId: string, part: number): Promise<ExportFile[]> {
  const files = (await findFiles(firmId)).filter((file) => file.part === part);
  if (files.length === 0) throw new AppError(404, 'EXPORT_PART_NOT_FOUND', 'There is no such part');
  return files;
}

/** Sends the files one after another from the storage to the browser. Nothing is kept on this server. */
export async function sendZip(firmId: string, files: ExportFile[], output: Writable): Promise<void> {
  const zip = new yazl.ZipFile();
  const stop = new AbortController();
  // Without a listener, a broken file would end the whole process.
  zip.on('error', () => stop.abort());

  const fill = async () => {
    const missing: string[] = [];
    for (const { id, path, createdAt } of files) {
      const file = await openFile(documentKey(firmId, id), stop.signal);
      if (!file) {
        missing.push(path);
        continue;
      }
      zip.addReadStream(file, path, { compress: false, mtime: createdAt });
      await finished(file, { signal: stop.signal });
    }
    if (missing.length > 0) {
      logger.error({ firmId, count: missing.length }, 'Documents are missing from the storage');
      zip.addBuffer(Buffer.from(`\uFEFFএই ফাইলগুলো পাওয়া যায়নি:\r\n${missing.join('\r\n')}\r\n`), 'পাওয়া যায়নি.txt');
    }
    zip.end();
  };
  try {
    await Promise.all([fill(), pipeline(zip.outputStream, output, { signal: stop.signal })]);
  } catch (error) {
    stop.abort();
    throw error;
  }
}
