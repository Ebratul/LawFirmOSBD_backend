import { z } from 'zod';

/** Bangladesh has no daylight saving, so the offset is fixed. */
const OFFSET = '+06:00';
const OFFSET_MS = 6 * 60 * 60_000;

/** A calendar day, such as "2027-01-31". */
export const dateSchema = z.iso.date();

/** The last moment of a day in Dhaka. */
export const endOfDay = (date: string): Date => new Date(`${date}T23:59:59.999${OFFSET}`);

/** The first day of the current month in Dhaka, as a plain date for the database. */
export function currentMonth(now = new Date()): Date {
  const local = new Date(now.getTime() + OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1));
}

export const addDays = (date: Date, days: number): Date => new Date(date.getTime() + days * 24 * 60 * 60_000);
