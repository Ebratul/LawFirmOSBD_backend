import { z } from 'zod';

/** Bangladesh has no daylight saving, so the offset is fixed. */
const OFFSET = '+06:00';
const OFFSET_MS = 6 * 60 * 60_000;

/** A calendar day, such as "2027-01-31". */
export const dateSchema = z.iso.date();

/** A calendar day in a sensible range, so a typing mistake such as 0227 is caught. */
export const courtDateSchema = dateSchema.refine((date) => date >= '1950-01-01' && date <= '2100-12-31', 'Enter a real date');

/** Plain dates are stored as midnight UTC. These two convert to and from "YYYY-MM-DD". */
export const toDbDate = (date: string): Date => new Date(`${date}T00:00:00Z`);
export const fromDbDate = (date: Date): string => date.toISOString().slice(0, 10);

/** Today in Dhaka, as "YYYY-MM-DD". */
export const todayInDhaka = (now = new Date()): string => fromDbDate(new Date(now.getTime() + OFFSET_MS));

/** The hour on a clock in Dhaka, 0 to 23. */
export const hourInDhaka = (now = new Date()): number => new Date(now.getTime() + OFFSET_MS).getUTCHours();

/** The first moment of a day in Dhaka. */
export const startOfDay = (date: string): Date => new Date(`${date}T00:00:00${OFFSET}`);

/** The last moment of a day in Dhaka. */
export const endOfDay = (date: string): Date => new Date(`${date}T23:59:59.999${OFFSET}`);

/** The first day of the current month in Dhaka, as a plain date for the database. */
export function currentMonth(now = new Date()): Date {
  const local = new Date(now.getTime() + OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1));
}

export const addDays = (date: Date, days: number): Date => new Date(date.getTime() + days * 24 * 60 * 60_000);
