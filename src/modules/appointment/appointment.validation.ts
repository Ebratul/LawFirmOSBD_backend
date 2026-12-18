import { z } from 'zod';
import { courtDateSchema } from '../../utils/dhaka-time.js';
import { pageQuerySchema } from '../../utils/pagination.js';
import { optionalId, optionalText, textSchema } from '../../utils/text.js';

export const appointmentParams = z.object({ appointmentId: z.uuid() });

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time, such as 17:30');

export const appointmentBody = z
  .strictObject({
    title: textSchema(200, 2),
    date: courtDateSchema,
    startTime: time,
    endTime: time.nullish().transform((value) => value ?? null),
    place: optionalText(200),
    note: optionalText(2000),
    clientId: optionalId,
    caseId: optionalId,
    memberId: optionalId,
  })
  .refine(({ startTime, endTime }) => !endTime || endTime > startTime, {
    path: ['endTime'],
    message: 'The end must be after the start',
  });

export const listAppointmentsQuery = pageQuerySchema.extend({
  from: courtDateSchema.optional(),
  to: courtDateSchema.optional(),
  /** Also finds appointments about a case of this client. */
  clientId: z.uuid().optional(),
  caseId: z.uuid().optional(),
  memberId: z.uuid().optional(),
});

export type AppointmentParams = z.infer<typeof appointmentParams>;
export type AppointmentInput = z.infer<typeof appointmentBody>;
export type ListAppointmentsQuery = z.infer<typeof listAppointmentsQuery>;
