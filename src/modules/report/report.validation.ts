import { z } from 'zod';
import { currentMonth, fromDbDate } from '../../utils/dhaka-time.js';

export const monthQuery = z.object({
  /** Such as "2026-12". This month when left out. */
  month: z
    .string()
    .regex(/^(19[5-9]\d|20\d\d)-(0[1-9]|1[0-2])$/)
    .default(() => fromDbDate(currentMonth()).slice(0, 7)),
});

export type MonthQuery = z.infer<typeof monthQuery>;
