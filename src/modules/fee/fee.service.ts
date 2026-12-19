import { lockFirm, withFirm, type Tx } from '../../config/database.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/app-error.js';
import { fromDbDate, toDbDate } from '../../utils/dhaka-time.js';
import { toSkipTake } from '../../utils/pagination.js';
import type { AuthContext } from '../../utils/request-context.js';
import type { ActivityAction } from '../activity/activity.interface.js';
import { recordActivity } from '../activity/activity.service.js';
import { assertCase, caseSummarySelect, toCaseSummary } from '../case/case.access.js';
import { lockCurrentClient } from '../client/client.service.js';
import { findAccounts, findDues, getDue, getTotals, whereAccounts, type Account } from './fee.account.js';
import type { AccountQuery, FeeInput, ListDuesQuery, ListFeesQuery, NewFeeInput } from './fee.validation.js';

export const ownerSelect = {
  case: { select: caseSummarySelect },
  client: { select: { id: true, name: true } },
} satisfies Prisma.FeeSelect;

export const getFeeTotals = (firmId: string, filter: AccountQuery) =>
  withFirm(firmId, async (tx) => getTotals(tx, firmId, await findAccounts(tx, firmId, filter)));

/** What is left to pay for one case or client. For a person who may take money but not see the accounts. */
export const getAccountDue = (firmId: string, account: Account) =>
  withFirm(firmId, async (tx) => ({ duePoisha: await getDue(tx, firmId, account) }));

export function listDues(firmId: string, { page, limit, ...filter }: ListDuesQuery) {
  return withFirm(firmId, async (tx) => {
    const { rows, total } = await findDues(tx, firmId, await findAccounts(tx, firmId, filter), toSkipTake({ page, limit }));
    const idsOf = (key: keyof Account) => rows.flatMap((row) => row[key] ?? []);
    // The phone is here so the reader can call about the money.
    const client = { select: { id: true, name: true, phone: true } };
    const cases = await tx.legalCase.findMany({
      where: { firmId, id: { in: idsOf('caseId') } },
      select: { ...caseSummarySelect, client },
    });
    const clients = await tx.client.findMany({ where: { firmId, id: { in: idsOf('clientId') } }, ...client });
    const items = rows.map(({ caseId, clientId, ...amounts }) => {
      const found = cases.find((item) => item.id === caseId);
      return {
        ...amounts,
        case: found ? toCaseSummary(found) : null,
        client: found?.client ?? clients.find((item) => item.id === clientId) ?? null,
      };
    });
    return { items, total };
  });
}

export function listFees(firmId: string, { page, limit, ...filter }: ListFeesQuery) {
  return withFirm(firmId, async (tx) => {
    const where = { firmId, cancelledAt: null, ...whereAccounts(await findAccounts(tx, firmId, filter)) };
    const fees = await tx.fee.findMany({
      where,
      select: { id: true, title: true, amountPoisha: true, agreedOn: true, ...ownerSelect },
      orderBy: [{ agreedOn: 'desc' }, { id: 'desc' }],
      ...toSkipTake({ page, limit }),
    });
    const items = fees.map((fee) => ({ ...fee, agreedOn: fromDbDate(fee.agreedOn), case: fee.case && toCaseSummary(fee.case) }));
    return { items, total: await tx.fee.count({ where }) };
  });
}

const toData = ({ title, amountPoisha, agreedOn }: FeeInput) => ({ title, amountPoisha, agreedOn: toDbDate(agreedOn) });

const log = (tx: Tx, { firmId, userId }: AuthContext, action: ActivityAction, feeId: string) =>
  recordActivity(tx, { firmId, actorId: userId, action, entityType: 'fee', entityId: feeId });

export function createFee(auth: AuthContext, input: NewFeeInput): Promise<{ id: string }> {
  const { firmId } = auth;
  const { caseId, clientId } = input;
  return withFirm(firmId, async (tx) => {
    if (caseId) await assertCase(tx, firmId, caseId);
    if (clientId) await lockCurrentClient(tx, firmId, clientId);
    const fee = await tx.fee.create({ data: { ...toData(input), caseId, clientId, firmId }, select: { id: true } });
    await log(tx, auth, 'fee.added', fee.id);
    return fee;
  });
}

async function findFee(tx: Tx, firmId: string, feeId: string) {
  const fee = await tx.fee.findFirst({
    where: { id: feeId, firmId },
    select: { caseId: true, clientId: true, amountPoisha: true, cancelledAt: true },
  });
  if (!fee) throw new AppError(404, 'FEE_NOT_FOUND', 'Fee not found');
  return fee;
}

/** A fee cannot shrink below the money that was already received for the case. Cancel the wrong payment first. */
async function assertCovered(tx: Tx, firmId: string, account: Account): Promise<void> {
  if ((await getDue(tx, firmId, account)) < 0) {
    throw new AppError(409, 'FEE_BELOW_PAID', 'More than this has already been received');
  }
}

export function updateFee(auth: AuthContext, feeId: string, input: FeeInput): Promise<void> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    await lockFirm(tx, firmId);
    const fee = await findFee(tx, firmId, feeId);
    if (fee.cancelledAt) throw new AppError(409, 'FEE_CANCELLED', 'This fee was cancelled');
    await tx.fee.updateMany({ where: { id: feeId, firmId }, data: toData(input) });
    await assertCovered(tx, firmId, fee);
    await log(tx, auth, 'fee.updated', feeId);
  });
}

/** Safe to send twice. */
export function cancelFee(auth: AuthContext, feeId: string): Promise<void> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    await lockFirm(tx, firmId);
    const fee = await findFee(tx, firmId, feeId);
    if (fee.cancelledAt) return;
    await tx.fee.updateMany({ where: { id: feeId, firmId }, data: { cancelledAt: new Date() } });
    await assertCovered(tx, firmId, fee);
    await log(tx, auth, 'fee.cancelled', feeId);
  });
}
