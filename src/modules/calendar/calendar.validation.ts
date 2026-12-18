import { z } from 'zod';
import { courtDateSchema } from '../../utils/dhaka-time.js';

const MAX_DAYS = 62;

export const calendarQuery = z
  .object({ from: courtDateSchema, to: courtDateSchema, memberId: z.uuid().optional() })
  .refine(({ from, to }) => from <= to && (Date.parse(to) - Date.parse(from)) / 86_400_000 < MAX_DAYS, {
    path: ['to'],
    message: `Choose a range of at most ${MAX_DAYS} days`,
  });

export type CalendarQuery = z.infer<typeof calendarQuery>;
