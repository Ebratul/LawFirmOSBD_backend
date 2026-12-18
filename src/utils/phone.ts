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

export function maskPhone(phone: string): string {
  return `${phone.slice(3, 6)}*****${phone.slice(-3)}`;
}
