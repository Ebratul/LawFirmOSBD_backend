import type { CourtLevel } from '../../generated/prisma/client.js';

/** For a case without a court name. The same words as in the frontend's messages/bn.json. */
const COURTS: Record<CourtLevel, string> = {
  APPELLATE_DIVISION: 'আপিল বিভাগ',
  HIGH_COURT_DIVISION: 'হাইকোর্ট বিভাগ',
  JUDGE_COURT: 'জজ আদালত',
  MAGISTRATE_COURT: 'ম্যাজিস্ট্রেট আদালত',
  TRIBUNAL: 'ট্রাইব্যুনাল',
};

const toBanglaDigits = (value: string): string =>
  value.replace(/\d/g, (digit) => String.fromCharCode(0x09e6 + Number(digit)));

interface ReminderInput {
  firmName: string;
  /** "YYYY-MM-DD" */
  date: string;
  number: string | null;
  year: number | null;
  courtLevel: CourtLevel;
  courtName: string | null;
}

/** No names of parties and no purpose: someone else may see the phone. */
export function reminderText({ firmName, date, number, year, courtLevel, courtName }: ReminderInput): string {
  const day = date.split('-').reverse().join('/');
  const reference = number ? `মামলা ${number}${year ? `/${year}` : ''}, ` : '';
  return `আগামীকাল ${toBanglaDigits(day)} আপনার মামলার তারিখ। ${toBanglaDigits(reference)}${courtName ?? COURTS[courtLevel]}। - ${firmName}`;
}
