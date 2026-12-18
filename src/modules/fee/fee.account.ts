import type { Tx } from '../../config/database.js';
import { Prisma } from '../../generated/prisma/client.js';
import { currentMonth, toDbDate, todayInDhaka } from '../../utils/dhaka-time.js';
import { findCaseIds } from '../case/case.service.js';
import { findClientIds } from '../client/client.service.js';

/** Where money is counted: one case, or one client for work without a case. Exactly one of the two is set. */
export interface Account {
  caseId: string | null;
  clientId: string | null;
}

/** Several accounts. Undefined means all accounts of the firm. */
export type Accounts = { caseIds: string[]; clientIds: string[] } | undefined;

interface AccountFilter {
  caseId?: string | undefined;
  /** Also finds the accounts of this client's cases. */
  clientId?: string | undefined;
  /** Used only without a case or client. */
  search?: string | undefined;
}

export async function findAccounts(tx: Tx, firmId: string, { caseId, clientId, search }: AccountFilter): Promise<Accounts> {
  if (caseId) return { caseIds: [caseId], clientIds: [] };
  if (clientId) return { caseIds: await findCaseIds(tx, firmId, { clientId }), clientIds: [clientId] };
  if (search) return { caseIds: await findCaseIds(tx, firmId, { search }), clientIds: await findClientIds(tx, firmId, search) };
  return undefined;
}

export const whereAccounts = (accounts: Accounts) =>
  accounts ? { OR: [{ caseId: { in: accounts.caseIds } }, { clientId: { in: accounts.clientIds } }] } : {};

/** Every fee and payment as one list. Sums are bigint, because a firm's total can pass the limit of a 4-byte number. */
function entries(firmId: string, accounts: Accounts): Prisma.Sql {
  const only = accounts
    ? Prisma.sql`AND (case_id = ANY(${accounts.caseIds}::uuid[]) OR client_id = ANY(${accounts.clientIds}::uuid[]))`
    : Prisma.empty;
  return Prisma.sql`
    SELECT case_id, client_id, amount_poisha::bigint AS agreed, 0::bigint AS paid, NULL::date AS paid_on
    FROM fees WHERE firm_id = ${firmId}::uuid AND cancelled_at IS NULL ${only}
    UNION ALL
    SELECT case_id, client_id, 0, amount_poisha, paid_on
    FROM fee_payments WHERE firm_id = ${firmId}::uuid ${only}`;
}

export interface Totals {
  agreedPoisha: number;
  paidPoisha: number;
  duePoisha: number;
  paidTodayPoisha: number;
  paidThisMonthPoisha: number;
}

/** One statement, so the numbers always agree with each other. */
export async function getTotals(tx: Tx, firmId: string, accounts: Accounts): Promise<Totals> {
  const [row] = await tx.$queryRaw<{ agreed: bigint; paid: bigint; today: bigint; month: bigint }[]>`
    SELECT coalesce(sum(agreed), 0)::bigint AS agreed,
           coalesce(sum(paid), 0)::bigint AS paid,
           coalesce(sum(paid) FILTER (WHERE paid_on = ${toDbDate(todayInDhaka())}::date), 0)::bigint AS today,
           coalesce(sum(paid) FILTER (WHERE paid_on >= ${currentMonth()}::date), 0)::bigint AS month
    FROM (${entries(firmId, accounts)}) AS entries`;
  if (!row) throw new Error('An aggregate always returns a row');
  const agreedPoisha = Number(row.agreed);
  const paidPoisha = Number(row.paid);
  return {
    agreedPoisha,
    paidPoisha,
    duePoisha: agreedPoisha - paidPoisha,
    paidTodayPoisha: Number(row.today),
    paidThisMonthPoisha: Number(row.month),
  };
}

/** Lock the firm first, so nothing changes between reading this and using it. */
export const getDue = async (tx: Tx, firmId: string, { caseId, clientId }: Account): Promise<number> =>
  (await getTotals(tx, firmId, { caseIds: caseId ? [caseId] : [], clientIds: clientId ? [clientId] : [] })).duePoisha;

interface DueRow {
  case_id: string | null;
  client_id: string | null;
  agreed: bigint;
  paid: bigint;
  total: bigint;
}

/** Accounts that still owe money, the largest amount first. */
export async function findDues(tx: Tx, firmId: string, accounts: Accounts, page: { skip: number; take: number }) {
  const rows = await tx.$queryRaw<DueRow[]>`
    WITH dues AS (
      SELECT case_id, client_id, sum(agreed)::bigint AS agreed, sum(paid)::bigint AS paid
      FROM (${entries(firmId, accounts)}) AS entries
      GROUP BY case_id, client_id
      HAVING sum(agreed) > sum(paid)
    )
    SELECT *, (SELECT count(*) FROM dues) AS total FROM dues
    ORDER BY agreed - paid DESC, coalesce(case_id, client_id)
    LIMIT ${page.take} OFFSET ${page.skip}`;
  return {
    total: Number(rows[0]?.total ?? 0),
    rows: rows.map((row) => ({
      caseId: row.case_id,
      clientId: row.client_id,
      agreedPoisha: Number(row.agreed),
      paidPoisha: Number(row.paid),
      duePoisha: Number(row.agreed - row.paid),
    })),
  };
}
