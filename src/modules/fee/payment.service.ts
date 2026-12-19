import { lockFirm, withFirm, type Tx } from '../../config/database.js';
import { can } from '../../config/permissions.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/app-error.js';
import { fromDbDate, toDbDate } from '../../utils/dhaka-time.js';
import { toSkipTake } from '../../utils/pagination.js';
import { toLatinDigits } from '../../utils/phone.js';
import type { AuthContext } from '../../utils/request-context.js';
import { recordActivity } from '../activity/activity.service.js';
import { getCaseClientName, toCaseSummary } from '../case/case.access.js';
import { getClientName } from '../client/client.service.js';
import { personSelect, toPerson } from '../member/member.service.js';
import { findAccounts, getDue, whereAccounts, type Account } from './fee.account.js';
import { ownerSelect } from './fee.service.js';
import type { ListPaymentsQuery, PaymentInput } from './fee.validation.js';

const paymentSelect = {
  id: true,
  receiptNo: true,
  amountPoisha: true,
  duePoisha: true,
  paidOn: true,
  method: true,
  reference: true,
  payerName: true,
  receivedBy: { select: personSelect },
  cancelledBy: { select: { cancelReason: true, createdAt: true, receivedBy: { select: personSelect } } },
  ...ownerSelect,
} satisfies Prisma.FeePaymentSelect;

const toView = ({ cancelledBy, ...row }: Prisma.FeePaymentGetPayload<{ select: typeof paymentSelect }>) => ({
  ...row,
  duePoisha: Number(row.duePoisha),
  paidOn: fromDbDate(row.paidOn),
  receivedBy: toPerson(row.receivedBy),
  case: row.case && toCaseSummary(row.case),
  cancelled: cancelledBy && {
    reason: cancelledBy.cancelReason,
    at: cancelledBy.createdAt,
    by: toPerson(cancelledBy.receivedBy),
  },
});

/** Only the payments themselves. A cancelled one is shown as cancelled, not as a second line. */
const REAL = { cancelsId: null } as const;

/** A person who does not keep the accounts sees only the money they took themselves. */
const visibleTo = ({ firmId, userId, role }: AuthContext) =>
  ({ firmId, ...REAL, ...(!can(role, 'fee:read') && { receivedById: userId }) }) satisfies Prisma.FeePaymentWhereInput;

/** "12" or "১২" means receipt 12 only. Case 12 is found with its year, "12/2026", so it cannot hide the receipt. */
function receiptSearch(search: string | undefined): number | undefined {
  const digits = toLatinDigits(search ?? '');
  return /^\d{1,6}$/.test(digits) ? Number(digits) : undefined;
}

export function listPayments(auth: AuthContext, { page, limit, from, to, ...filter }: ListPaymentsQuery) {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    const receiptNo = filter.caseId || filter.clientId ? undefined : receiptSearch(filter.search);
    const where: Prisma.FeePaymentWhereInput = {
      ...visibleTo(auth),
      ...((from || to) && { paidOn: { ...(from && { gte: toDbDate(from) }), ...(to && { lte: toDbDate(to) }) } }),
      ...(receiptNo ? { receiptNo } : whereAccounts(await findAccounts(tx, firmId, filter))),
    };
    const payments = await tx.feePayment.findMany({
      where,
      select: paymentSelect,
      orderBy: [{ paidOn: 'desc' }, { id: 'desc' }],
      ...toSkipTake({ page, limit }),
    });
    return { items: payments.map(toView), total: await tx.feePayment.count({ where }) };
  });
}

const notFound = () => new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment not found');

export function getPayment(auth: AuthContext, paymentId: string) {
  return withFirm(auth.firmId, async (tx) => {
    const payment = await tx.feePayment.findFirst({ where: { id: paymentId, ...visibleTo(auth) }, select: paymentSelect });
    if (!payment) throw notFound();
    return toView(payment);
  });
}

const getPayerName = (tx: Tx, firmId: string, { caseId, clientId }: Account): Promise<string> => {
  if (caseId) return getCaseClientName(tx, firmId, caseId);
  if (clientId) return getClientName(tx, firmId, clientId);
  throw new Error('paymentBody must ask for an account');
};

/** The payment that this request already saved, if the answer got lost on the way back. */
async function findRepeat(tx: Tx, firmId: string, input: PaymentInput): Promise<{ id: string } | undefined> {
  const saved = await tx.feePayment.findFirst({
    where: { firmId, requestId: input.requestId },
    select: { id: true, caseId: true, clientId: true, amountPoisha: true, paidOn: true, method: true },
  });
  if (!saved) return undefined;
  const same =
    saved.caseId === input.caseId &&
    saved.clientId === input.clientId &&
    saved.amountPoisha === input.amountPoisha &&
    fromDbDate(saved.paidOn) === input.paidOn &&
    saved.method === input.method;
  if (!same) throw new AppError(409, 'PAYMENT_ALREADY_SAVED', 'This payment was already saved with other details');
  return { id: saved.id };
}

/** The firm is locked, so receipt numbers have no gaps and two people cannot take the same due twice. */
export function receivePayment(auth: AuthContext, input: PaymentInput): Promise<{ id: string }> {
  const { firmId, userId } = auth;
  const { paidOn, payerName, ...details } = input;
  return withFirm(firmId, async (tx) => {
    await lockFirm(tx, firmId);
    const repeat = await findRepeat(tx, firmId, input);
    if (repeat) return repeat;

    const clientName = await getPayerName(tx, firmId, input);
    const due = await getDue(tx, firmId, input);
    if (input.amountPoisha > due) throw new AppError(409, 'PAYMENT_TOO_LARGE', 'This is more than what is due');

    const last = await tx.feePayment.aggregate({ where: { firmId }, _max: { receiptNo: true } });
    const receiptNo = (last._max.receiptNo ?? 0) + 1;
    const payment = await tx.feePayment.create({
      data: {
        ...details,
        firmId,
        receiptNo,
        paidOn: toDbDate(paidOn),
        payerName: payerName ?? clientName,
        duePoisha: due - input.amountPoisha,
        receivedById: userId,
      },
      select: { id: true },
    });
    await recordActivity(tx, {
      firmId,
      actorId: userId,
      action: 'payment.received',
      entityType: 'payment',
      entityId: payment.id,
      metadata: { receipt: String(receiptNo) },
    });
    return payment;
  });
}

/** Adds a row that takes the money back out. The payment and its receipt number stay. Safe to send twice. */
export function cancelPayment({ firmId, userId }: AuthContext, paymentId: string, reason: string): Promise<void> {
  return withFirm(firmId, async (tx) => {
    await lockFirm(tx, firmId);
    const payment = await tx.feePayment.findFirst({
      where: { id: paymentId, firmId, ...REAL },
      select: {
        caseId: true,
        clientId: true,
        amountPoisha: true,
        paidOn: true,
        method: true,
        payerName: true,
        receiptNo: true,
        cancelledBy: { select: { id: true } },
      },
    });
    if (!payment) throw notFound();
    const { cancelledBy, receiptNo, amountPoisha, ...copied } = payment;
    if (cancelledBy) return;
    await tx.feePayment.create({
      data: {
        ...copied,
        firmId,
        cancelsId: paymentId,
        cancelReason: reason,
        amountPoisha: -amountPoisha,
        duePoisha: (await getDue(tx, firmId, payment)) + amountPoisha,
        receivedById: userId,
      },
    });
    await recordActivity(tx, {
      firmId,
      actorId: userId,
      action: 'payment.cancelled',
      entityType: 'payment',
      entityId: paymentId,
      metadata: { receipt: String(receiptNo) },
    });
  });
}
