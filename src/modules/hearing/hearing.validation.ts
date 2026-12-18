import { z } from 'zod';
import { courtDateSchema } from '../../utils/dhaka-time.js';
import { pageQuerySchema } from '../../utils/pagination.js';
import { optionalText, textSchema } from '../../utils/text.js';

export const hearingParams = z.object({ hearingId: z.uuid() });

const purpose = textSchema(150, 2);

export const scheduleBody = z.strictObject({ date: courtDateSchema, purpose });

/** `date` can change only while there is no result. `result` can be corrected only after there is one. */
export const updateHearingBody = z
  .strictObject({ date: courtDateSchema.optional(), purpose: purpose.optional(), result: textSchema(5000, 0).optional() })
  .refine((body) => Object.values(body).some((value) => value !== undefined), 'Provide a change');

export const resultBody = z.strictObject({
  status: z.enum(['HELD', 'ADJOURNED']),
  result: optionalText(5000),
  /** Null when the court gave no date. The case then shows a warning until someone adds one. */
  next: scheduleBody.nullable(),
});

export const listHearingsQuery = pageQuerySchema
  .extend({
    from: courtDateSchema.optional(),
    to: courtDateSchema.optional(),
    responsibleId: z.uuid().optional(),
    /** Past dates that still have no result. */
    pending: z.stringbool().default(false),
  })
  .refine(({ from, to }) => !from || !to || from <= to, { path: ['to'], message: '`to` is before `from`' });

export type HearingParams = z.infer<typeof hearingParams>;
export type ScheduleInput = z.infer<typeof scheduleBody>;
export type UpdateHearingInput = z.infer<typeof updateHearingBody>;
export type ResultInput = z.infer<typeof resultBody>;
export type ListHearingsQuery = z.infer<typeof listHearingsQuery>;
export type PageQuery = z.infer<typeof pageQuerySchema>;
