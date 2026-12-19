import type { Prisma } from '../../generated/prisma/client.js';
import { addDays, endOfDay, todayInDhaka } from '../../utils/dhaka-time.js';

/** A firm where people can work: not suspended, and not past the day of its deletion. */
export const openFirm = (now = new Date()): Prisma.FirmWhereInput => ({
  status: 'ACTIVE',
  OR: [{ deletionDueAt: null }, { deletionDueAt: { gt: now } }],
});

/**
 * Time to change one's mind, and for the other owners to notice. The privacy policy promises deletion within 30 days.
 */
const WAIT_DAYS = 14;

/** The end of a day in Dhaka, so that the date alone tells until when it can be cancelled. */
export const deletionDue = (now = new Date()): Date => endOfDay(todayInDhaka(addDays(now, WAIT_DAYS)));
