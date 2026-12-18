import { z } from 'zod';
import { FEATURE_KEYS } from '../../../config/features.js';
import { limitSchema } from '../firm/admin-firm.validation.js';

export const planParams = z.object({ planId: z.uuid() });

export const planBody = z.strictObject({
  name: z.string().trim().min(2).max(60),
  monthlyPricePoisha: z.number().int().min(0).max(1_000_000_00),
  isActive: z.boolean(),
  /** Only the features that are part of the plan. */
  features: z
    .array(z.strictObject({ key: z.enum(FEATURE_KEYS), limit: limitSchema.default(null) }))
    .refine((items) => new Set(items.map((item) => item.key)).size === items.length, 'Each feature can appear once'),
});

export type PlanParams = z.infer<typeof planParams>;
export type PlanInput = z.infer<typeof planBody>;
