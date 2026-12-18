import { z } from 'zod';

/** Converts Bangla digits (০-৯) to Latin digits. */
export function toLatinDigits(value: string): string {
  return value.replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - 0x09e6));
}

/** Accepts 01712-345678, 8801712345678 or ০১৭১২৩৪৫৬৭৮. Output is always +8801XXXXXXXXX. */
export const phoneSchema = z
  .string()
  .max(40)
  .transform((value) => toLatinDigits(value).replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^(?:\+?88)?01[3-9]\d{8}$/, 'Enter a valid Bangladeshi mobile number'))
  .transform((value) => `+88${value.slice(-11)}`);

/** Turns typed search text into digits that match a stored number, or undefined if it is not a number. */
export function phoneSearch(value: string): string | undefined {
  const digits = toLatinDigits(value).replace(/[\s+-]/g, '');
  return /^\d{3,}$/.test(digits) ? digits : undefined;
}

export function maskPhone(phone: string): string {
  return `${phone.slice(3, 6)}*****${phone.slice(-3)}`;
}
