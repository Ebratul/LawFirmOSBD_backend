import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../generated/prisma/client.js';
import { env } from './env.js';

/**
 * Unscoped client, for tables without Row-Level Security (users, sessions, OTP codes).
 * Firm-owned tables return no rows through it; use `withFirm`.
 */
export const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });

export type Tx = Prisma.TransactionClient;

/**
 * Makes other callers wait, when a rule depends on several rows of a firm. `NO KEY` lets ordinary inserts through,
 * which only refer to the firm, so this cannot lock up with work that does not call it.
 */
export async function lockFirm(tx: Tx, firmId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM firms WHERE id = ${firmId}::uuid FOR NO KEY UPDATE`;
}

interface TxOptions {
  isolationLevel?: Prisma.TransactionIsolationLevel;
  /** Milliseconds. The default is 5 seconds. */
  timeout?: number;
}

function scoped<T>(setting: string, value: string, run: (tx: Tx) => Promise<T>, options?: TxOptions): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config(${setting}, ${value}, true)`;
    return run(tx);
  }, options);
}

/** Runs queries as one firm. Postgres hides every other firm's rows. */
export const withFirm = <T>(firmId: string, run: (tx: Tx) => Promise<T>, options?: TxOptions): Promise<T> =>
  scoped('app.firm_id', firmId, run, options);

/**
 * Runs queries across firms. Only for steps that happen before the firm is known:
 * sign-up, login, session lookup and accepting an invitation, and for a job that asks which firms have work to do.
 */
export const withSystem = <T>(run: (tx: Tx) => Promise<T>): Promise<T> => scoped('app.system', 'on', run);

/**
 * For the Super Admin. Postgres opens only firms, members, subscriptions, overrides and usage.
 * Never add a policy that lets this read clients, cases or documents.
 */
export const withPlatform = <T>(run: (tx: Tx) => Promise<T>, options?: TxOptions): Promise<T> =>
  scoped('app.platform', 'on', run, options);
