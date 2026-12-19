import { z } from 'zod';
import { PaymentMethod } from '../../generated/prisma/client.js';
import { courtDateSchema, todayInDhaka } from '../../utils/dhaka-time.js';
import { pageQuerySchema } from '../../utils/pagination.js';
import { optionalId, optionalText, searchSchema, textSchema } from '../../utils/text.js';

/** One crore taka. It catches typing mistakes and fits the database column. */
const MAX_POISHA = 1_00_00_000 * 100;

const amountPoisha = z.number().int().min(1).max(MAX_POISHA);

/** Money belongs to a case, or to a client when there is no case. */
const account = { caseId: optionalId, clientId: optionalId };

const oneAccount = {
  check: ({ caseId, clientId }: { caseId: string | null; clientId: string | null }) => !caseId !== !clientId,
  error: { path: ['caseId'], message: 'Give a case or a client, not both' },
};

const feeDetails = { title: textSchema(150, 2), amountPoisha, agreedOn: courtDateSchema };

export const feeParams = z.object({ feeId: z.uuid() });
export const newFeeBody = z.strictObject({ ...account, ...feeDetails }).refine(oneAccount.check, oneAccount.error);
export const feeBody = z.strictObject(feeDetails);

export const accountQuery = z.object({ caseId: z.uuid().optional(), clientId: z.uuid().optional() });
export const oneAccountQuery = z.object(account).refine(oneAccount.check, oneAccount.error);
export const listFeesQuery = pageQuerySchema.extend(accountQuery.shape);
export const listDuesQuery = listFeesQuery.extend({ search: searchSchema });

export const paymentParams = z.object({ paymentId: z.uuid() });

export const paymentBody = z
  .strictObject({
    ...account,
    /** A new one for each payment. Sending it again returns the payment that was saved the first time. */
    requestId: z.uuid(),
    amountPoisha,
    paidOn: courtDateSchema.refine((day) => day <= todayInDhaka(), 'This day has not come yet'),
    method: z.enum(PaymentMethod),
    reference: optionalText(60),
    /** The client, when left out. */
    payerName: optionalText(150),
  })
  .refine(oneAccount.check, oneAccount.error);

export const cancelPaymentBody = z.strictObject({ reason: textSchema(300, 3) });

export const listPaymentsQuery = listDuesQuery
  .extend({ from: courtDateSchema.optional(), to: courtDateSchema.optional() })
  .refine(({ from, to }) => !from || !to || from <= to, { path: ['to'], message: '`to` is before `from`' });

export type FeeParams = z.infer<typeof feeParams>;
export type NewFeeInput = z.infer<typeof newFeeBody>;
export type FeeInput = z.infer<typeof feeBody>;
export type AccountQuery = z.infer<typeof accountQuery>;
export type OneAccountQuery = z.infer<typeof oneAccountQuery>;
export type ListFeesQuery = z.infer<typeof listFeesQuery>;
export type ListDuesQuery = z.infer<typeof listDuesQuery>;
export type PaymentParams = z.infer<typeof paymentParams>;
export type PaymentInput = z.infer<typeof paymentBody>;
export type CancelPaymentInput = z.infer<typeof cancelPaymentBody>;
export type ListPaymentsQuery = z.infer<typeof listPaymentsQuery>;
