import { db, withSystem } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { removeFolder } from '../../utils/storage.js';
import { firmFolder } from '../document/document.service.js';

const HOUR = 60 * 60_000;

/**
 * Removes firms whose waiting time is over: first the files, then every row. If something fails, the next run starts again.
 * Nobody can sign in since the due time. The extra hour lets upload links and running requests end first.
 */
export async function deleteDueFirms(now = new Date()): Promise<void> {
  const firms = await withSystem((tx) =>
    tx.firm.findMany({
      where: { status: 'ACTIVE', deletionDueAt: { lt: new Date(now.getTime() - HOUR) } },
      select: { id: true },
    }),
  );
  for (const { id } of firms) {
    try {
      const files = await removeFolder(firmFolder(id));
      // The API has no right to delete business rows. This function has, and it checks the due time again.
      const [row] = await db.$queryRaw<{ deleted: boolean }[]>`SELECT app_delete_firm(${id}::uuid) AS deleted`;
      if (row?.deleted) logger.info({ firmId: id, files }, 'A firm was deleted at the request of its owner');
    } catch (error) {
      logger.error({ err: error, firmId: id }, 'Deleting a firm failed');
    }
  }
}

/** At the start and then every hour. Returns a function that stops it and waits for the firm in progress. */
export function startDeletions(): () => Promise<void> {
  let running: Promise<void> | undefined;
  const run = () => {
    running ??= deleteDueFirms()
      .catch((error: unknown) => logger.error({ err: error }, 'Looking for firms to delete failed'))
      .finally(() => {
        running = undefined;
      });
  };
  run();
  const timer = setInterval(run, HOUR);
  return async () => {
    clearInterval(timer);
    await running;
  };
}
