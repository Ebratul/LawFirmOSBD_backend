import { db } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../utils/app-error.js';
import type { HealthStatus } from './health.interface.js';

/** Asks the database too, because the API can do nothing without it. */
export async function getHealth(): Promise<HealthStatus> {
  try {
    await db.$queryRaw`SELECT 1`;
  } catch (error) {
    logger.error({ err: error }, 'The database does not answer');
    throw new AppError(503, 'DATABASE_UNAVAILABLE', 'The database does not answer');
  }
  return { status: 'ok', uptimeSeconds: Math.floor(process.uptime()) };
}
