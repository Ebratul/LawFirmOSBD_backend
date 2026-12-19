import type {
  AppointmentStatus, CaseCategory, CaseOutcome, CaseStatus, ClientType, CourtLevel, DocumentCategory, HearingStatus, MemberRole,
  NoteKind, PartyRole, PaymentMethod, SmsStatus, TaskStatus,
} from '../../generated/prisma/client.js';

/** The copy is in Bangla. The same words as in the frontend's messages/bn.json. */
export const ROLE: Record<MemberRole, string> = { OWNER: 'চেম্বার প্রধান', LAWYER: 'আইনজীবী', JUNIOR: 'জুনিয়র আইনজীবী', CLERK: 'ক্লার্ক (মুহুরি)', ACCOUNTANT: 'হিসাবরক্ষক' };
export const CLIENT_TYPE: Record<ClientType, string> = { INDIVIDUAL: 'ব্যক্তি', ORGANIZATION: 'প্রতিষ্ঠান' };
export const CASE_CATEGORY: Record<CaseCategory, string> = { CIVIL: 'দেওয়ানি', CRIMINAL: 'ফৌজদারি', FAMILY: 'পারিবারিক', WRIT: 'রিট', LABOUR: 'শ্রম', REVENUE: 'রাজস্ব ও ভূমি', OTHER: 'অন্যান্য' };
export const PARTY: Record<PartyRole, string> = { PLAINTIFF: 'বাদী', DEFENDANT: 'বিবাদী', COMPLAINANT: 'ফরিয়াদি', ACCUSED: 'আসামি', PETITIONER: 'দরখাস্তকারী', RESPONDENT: 'প্রতিপক্ষ', APPELLANT: 'আপিলকারী' };
export const COURT: Record<CourtLevel, string> = { JUDGE_COURT: 'জজ আদালত', MAGISTRATE_COURT: 'ম্যাজিস্ট্রেট আদালত', TRIBUNAL: 'ট্রাইব্যুনাল ও বিশেষ আদালত', HIGH_COURT_DIVISION: 'হাইকোর্ট বিভাগ', APPELLATE_DIVISION: 'আপিল বিভাগ' };
export const CASE_STATUS: Record<CaseStatus, string> = { OPEN: 'চলমান', CLOSED: 'নিষ্পন্ন' };
export const OUTCOME: Record<CaseOutcome, string> = { WON: 'মক্কেলের পক্ষে', LOST: 'মক্কেলের বিপক্ষে', SETTLED: 'আপস', WITHDRAWN: 'প্রত্যাহার', OTHER: 'অন্যান্য' };
export const HEARING: Record<HearingStatus, string> = { SCHEDULED: 'ধার্য', HELD: 'শুনানি হয়েছে', ADJOURNED: 'মুলতবি', CANCELLED: 'বাতিল' };
export const TASK: Record<TaskStatus, string> = { TODO: 'বাকি', DONE: 'শেষ', CANCELLED: 'বাতিল' };
export const APPOINTMENT: Record<AppointmentStatus, string> = { SCHEDULED: 'ঠিক আছে', CANCELLED: 'বাতিল' };
export const DOCUMENT: Record<DocumentCategory, string> = { VAKALATNAMA: 'ওকালতনামা', PLEADING: 'আরজি বা জবাব', PETITION: 'আবেদন', ORDER: 'আদেশ বা রায়', EVIDENCE: 'সাক্ষ্যপ্রমাণ', DEED: 'দলিল', IDENTITY: 'পরিচয়পত্র', LETTER: 'নোটিশ বা চিঠি', OTHER: 'অন্যান্য' };
export const PAYMENT: Record<PaymentMethod, string> = { CASH: 'নগদ', BKASH: 'বিকাশ', NAGAD: 'নগদ (মোবাইল ব্যাংকিং)', BANK: 'ব্যাংক ট্রান্সফার', CHEQUE: 'চেক', OTHER: 'অন্যান্য' };
export const NOTE: Record<NoteKind, string> = { CALL: 'ফোন', MEETING: 'সাক্ষাৎ', OTHER: 'অন্যান্য' };
export const SMS: Record<SmsStatus, string> = { SENDING: 'যাচ্ছে', SENT: 'গেছে', FAILED: 'যায়নি', UNKNOWN: 'নিশ্চিত নয়' };
