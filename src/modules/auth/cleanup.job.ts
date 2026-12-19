import { db } from '../../config/database.js';
import { logger } from '../../config/logger.js';

const DAY = 24 * 60 * 60_000;

/** Old codes and sessions hold phone numbers and browser names that nobody needs any more. */
export async function cleanUp(now = Date.now()): Promise<void> {
  const ago = (days: number) => new Date(now - days * DAY);
  await db.otpCode.deleteMany({ where: { createdAt: { lt: ago(1) } } });
  // A month, so that a person who returns late is still taken to the firm they used last.
  await db.session.deleteMany({ where: { expiresAt: { lt: ago(30) } } });
  await db.adminSession.deleteMany({ where: { expiresAt: { lt: ago(30) } } });
  await db.trustedDevice.deleteMany({ where: { expiresAt: { lt: ago(0) } } });
}

/** At the start and then once a day. Returns a function that stops it. */
export function startCleanUp(): () => void {
  const run = () => void cleanUp().catch((error: unknown) => logger.error({ err: error }, 'Cleaning up failed'));
  run();
  const timer = setInterval(run, DAY);
  return () => clearInterval(timer);
}
