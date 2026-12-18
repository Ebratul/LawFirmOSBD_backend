import { z } from 'zod';
import { FEATURE_KEYS } from '../../../config/features.js';
import { FirmStatus } from '../../../generated/prisma/client.js';
import { dateSchema } from '../../../utils/dhaka-time.js';
import { pageQuerySchema } from '../../../utils/pagination.js';

const reason = z.string().trim().min(3).max(200);
export const limitSchema = z.number().int().min(0).max(10_000_000).nullable();

export const listFirmsQuery = pageQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  status: z.enum(['TRIAL', 'ACTIVE', 'GRACE', 'EXPIRED', 'SUSPENDED']).optional(),
});
export const firmParams = z.object({ firmId: z.uuid() });
export const overrideParams = firmParams.extend({ key: z.enum(FEATURE_KEYS) });

export const updateFirmBody = z.strictObject({ status: z.enum(FirmStatus), reason });

export const setSubscriptionBody = z.strictObject({
  planId: z.uuid(),
  /** The last paid day, counted in Dhaka. */
  periodEnd: dateSchema,
  /** For example the bKash transaction number. */
  note: reason,
});

export const setOverrideBody = z.strictObject({
  enabled: z.boolean(),
  limit: limitSchema.default(null),
  /** The last day it applies. Leave out for no end. */
  expiresOn: dateSchema.nullable().default(null),
  /** Optional, so that a feature can be switched with one click. */
  reason: z.string().trim().max(200).default(''),
});

export type ListFirmsQuery = z.infer<typeof listFirmsQuery>;
export type FirmParams = z.infer<typeof firmParams>;
export type OverrideParams = z.infer<typeof overrideParams>;
export type UpdateFirmInput = z.infer<typeof updateFirmBody>;
export type SetSubscriptionInput = z.infer<typeof setSubscriptionBody>;
export type SetOverrideInput = z.infer<typeof setOverrideBody>;
