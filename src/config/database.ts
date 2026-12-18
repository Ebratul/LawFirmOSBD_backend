import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../generated/prisma/client.js';
import { env } from './env.js';

/**
 * Unscoped client, for tables without Row-Level Security (users, sessions, OTP codes).
 * Firm-owned tables return no rows through it; use `withFirm`.
 */
export const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });

export type Tx = Prisma.TransactionClient;

/** Runs queries as one firm. Postgres hides every other firm's rows. */
export function withFirm<T>(firmId: string, run: (tx: Tx) => Promise<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.firm_id', ${firmId}, true)`;
    return run(tx);
  });
}

/**
 * Runs queries across firms. Only for steps that happen before the firm is known:
 * sign-up, login, session lookup and accepting an invitation.
 */
export function withSystem<T>(run: (tx: Tx) => Promise<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.system', 'on', true)`;
    return run(tx);
  });
}
