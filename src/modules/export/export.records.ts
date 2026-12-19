import { withFirm } from '../../config/database.js';
import { todayInDhaka } from '../../utils/dhaka-time.js';
import { toXlsx, type Cell, type Sheet } from '../../utils/xlsx.js';
import { listFiles, numberRows } from './export.files.js';
import * as label from './export.labels.js';

const OFFSET_MS = 6 * 60 * 60_000;
const day = (date: Date | null): string | null => date && date.toISOString().slice(0, 10);
const time = (date: Date): string => new Date(date.getTime() + OFFSET_MS).toISOString().slice(0, 16).replace('T', ' ');
const taka = (poisha: number | bigint): number => Number(poisha) / 100;
const phone = (value: string | null): string | null => value && value.replace(/^\+88/, '');
/** COXS_BAZAR becomes Coxs Bazar. */
const place = (key: string | null): string | null => key && key.toLowerCase().replace(/(^|_)(\w)/g, (_, gap: string, letter: string) => (gap ? ' ' : '') + letter.toUpperCase());

function sheet<T>(name: string, rows: T[], columns: [string, (row: T, index: number) => Cell][]): Sheet {
  return { name, header: columns.map(([title]) => title), rows: rows.map((row, index) => columns.map(([, read]) => read(row, index))) };
}

/** Everything that the chamber entered, as one Excel file. It is read in one go, so all sheets show the same moment. */
export async function buildRecords(firmId: string): Promise<Buffer> {
  const sheets = await withFirm(
    firmId,
    async (tx): Promise<Sheet[]> => {
      const all = { where: { firmId }, orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }] };
      const firm = await tx.firm.findUniqueOrThrow({ where: { id: firmId }, select: { name: true, createdAt: true } });
      const members = await tx.firmMember.findMany({ ...all, include: { user: { select: { name: true, phone: true } } } });
      const numbers = await numberRows(tx, firmId);
      const files = new Map((await listFiles(tx, firmId, numbers)).map((file) => [file.id, file]));

      const people = new Map(members.map(({ userId, user }) => [userId, user.name]));
      const person = (id: string | null) => (id ? (people.get(id) ?? null) : null);
      const clientNo = (row: { clientId?: string | null; caseId?: string | null }) =>
        numbers.clients.get((row.caseId ? numbers.cases.get(row.caseId)?.clientId : row.clientId) ?? '');
      const caseNo = (id: string | null) => (id ? (numbers.cases.get(id)?.no ?? null) : null);
      /** The same three columns wherever a row belongs to a client or a case. */
      const owner = <T extends { clientId?: string | null; caseId: string | null }>(): [string, (row: T) => Cell][] => [
        ['মক্কেল ক্রমিক', (row) => clientNo(row)?.no ?? null],
        ['মক্কেল', (row) => clientNo(row)?.name ?? null],
        ['মামলা ক্রমিক', (row) => caseNo(row.caseId)],
      ];

      return [
        sheet('চেম্বার', [firm], [
          ['চেম্বারের নাম', (row) => row.name],
          ['অ্যাকাউন্ট খোলা', (row) => time(row.createdAt)],
          ['এই কপির তারিখ', () => todayInDhaka()],
        ]),
        sheet('সদস্য', members, [
          ['নাম', (row) => row.user.name],
          ['ফোন', (row) => phone(row.user.phone)],
          ['ভূমিকা', (row) => label.ROLE[row.role]],
          ['অবস্থা', (row) => (row.status === 'ACTIVE' ? 'চালু' : 'বন্ধ')],
          ['যোগ দিয়েছেন', (row) => time(row.createdAt)],
        ]),
        sheet('মক্কেল', await tx.client.findMany(all), [
          ['ক্রমিক', (_, index) => index + 1],
          ['নাম', (row) => row.name],
          ['ধরন', (row) => label.CLIENT_TYPE[row.type]],
          ['ফোন', (row) => phone(row.phone)],
          ['যোগাযোগের ব্যক্তি', (row) => row.contactName],
          ['ঠিকানা', (row) => row.address],
          ['SMS পেতে রাজি', (row) => (row.smsAllowed ? 'হ্যাঁ' : 'না')],
          ['নোট', (row) => row.note],
          ['আর্কাইভ', (row) => row.archivedAt && time(row.archivedAt)],
          ['যোগ হয়েছে', (row) => time(row.createdAt)],
        ]),
        sheet('মামলা', await tx.legalCase.findMany(all), [
          ['ক্রমিক', (_, index) => index + 1],
          ['মক্কেল ক্রমিক', (row) => numbers.clients.get(row.clientId)?.no ?? null],
          ['মক্কেল', (row) => numbers.clients.get(row.clientId)?.name ?? null],
          ['মক্কেলের পক্ষ', (row) => label.PARTY[row.clientRole]],
          ['বিপক্ষ', (row) => row.opposingParty],
          ['বিষয়', (row) => label.CASE_CATEGORY[row.category]],
          ['মামলার ধরন', (row) => row.caseType],
          ['নম্বর', (row) => row.number],
          ['সাল', (row) => row.year],
          ['আদালতের স্তর', (row) => label.COURT[row.courtLevel]],
          ['আদালত', (row) => row.courtName],
          ['জেলা', (row) => place(row.district)],
          ['ধারা', (row) => row.lawSections],
          ['দায়ের', (row) => day(row.filedOn)],
          ['দায়িত্বে', (row) => person(row.responsibleId)],
          ['নোট', (row) => row.note],
          ['অবস্থা', (row) => label.CASE_STATUS[row.status]],
          ['ফল', (row) => row.outcome && label.OUTCOME[row.outcome]],
          ['নিষ্পত্তির তারিখ', (row) => day(row.closedOn)],
          ['নিষ্পত্তির নোট', (row) => row.closingNote],
          ['যোগ হয়েছে', (row) => time(row.createdAt)],
        ]),
        sheet('শুনানি', await tx.hearing.findMany({ where: { firmId }, orderBy: [{ date: 'asc' }, { id: 'asc' }] }), [
          ...owner<{ caseId: string }>(),
          ['তারিখ', (row) => day(row.date)],
          ['কী জন্য', (row) => row.purpose],
          ['অবস্থা', (row) => label.HEARING[row.status]],
          ['ফল', (row) => row.result],
        ]),
        sheet('টাস্ক', await tx.task.findMany(all), [
          ['কাজ', (row) => row.title],
          ['নোট', (row) => row.note],
          ['মামলা ক্রমিক', (row) => caseNo(row.caseId)],
          ['দায়িত্বে', (row) => person(row.assigneeId)],
          ['শেষ তারিখ', (row) => day(row.dueOn)],
          ['জরুরি', (row) => (row.urgent ? 'হ্যাঁ' : null)],
          ['অবস্থা', (row) => label.TASK[row.status]],
          ['শেষ হয়েছে', (row) => row.finishedAt && time(row.finishedAt)],
        ]),
        sheet('সাক্ষাৎ', await tx.appointment.findMany({ where: { firmId }, orderBy: [{ date: 'asc' }, { id: 'asc' }] }), [
          ['বিষয়', (row) => row.title],
          ['তারিখ', (row) => day(row.date)],
          ['শুরু', (row) => row.startTime],
          ['শেষ', (row) => row.endTime],
          ['জায়গা', (row) => row.place],
          ['নোট', (row) => row.note],
          ...owner(),
          ['কার সাথে', (row) => person(row.memberId)],
          ['অবস্থা', (row) => label.APPOINTMENT[row.status]],
        ]),
        sheet('ডকুমেন্ট', await tx.document.findMany({ ...all, where: { firmId, status: 'READY' } }), [
          ['শিরোনাম', (row) => row.title],
          ['ধরন', (row) => label.DOCUMENT[row.category]],
          ['ফাইলের নাম', (row) => row.fileName],
          ...owner(),
          ['কোন ZIP', (row) => files.get(row.id)?.part ?? null],
          ['ZIP-এর ভেতরে', (row) => files.get(row.id)?.path ?? null],
          ['যোগ করেছেন', (row) => person(row.uploadedById)],
          ['যোগ হয়েছে', (row) => time(row.createdAt)],
          ['আর্কাইভ', (row) => row.archivedAt && time(row.archivedAt)],
        ]),
        sheet('ফি', await tx.fee.findMany(all), [
          ...owner(),
          ['বিবরণ', (row) => row.title],
          ['টাকা', (row) => taka(row.amountPoisha)],
          ['তারিখ', (row) => day(row.agreedOn)],
          ['বাতিল', (row) => row.cancelledAt && time(row.cancelledAt)],
        ]),
        sheet('জমা ও রসিদ', await tx.feePayment.findMany({ ...all, include: { cancels: { select: { receiptNo: true } } } }), [
          ['রসিদ নম্বর', (row) => row.receiptNo],
          ['বাতিল করা রসিদ', (row) => row.cancels?.receiptNo ?? null],
          ['তারিখ', (row) => day(row.paidOn)],
          ...owner(),
          ['যিনি দিয়েছেন', (row) => row.payerName],
          ['টাকা', (row) => taka(row.amountPoisha)],
          ['এরপর বাকি', (row) => taka(row.duePoisha)],
          ['মাধ্যম', (row) => label.PAYMENT[row.method]],
          ['রেফারেন্স', (row) => row.reference],
          ['যিনি নিয়েছেন', (row) => person(row.receivedById)],
          ['বাতিলের কারণ', (row) => row.cancelReason],
        ]),
        sheet('কথাবার্তার নোট', await tx.contactNote.findMany({ ...all, where: { firmId, removedAt: null } }), [
          ...owner(),
          ['মাধ্যম', (row) => label.NOTE[row.kind]],
          ['তারিখ', (row) => day(row.happenedOn)],
          ['নোট', (row) => row.text],
          ['লিখেছেন', (row) => person(row.authorId)],
        ]),
        sheet('SMS', await tx.smsMessage.findMany(all), [
          ...owner(),
          ['ফোন', (row) => phone(row.phone)],
          ['লেখা', (row) => row.text],
          ['অবস্থা', (row) => label.SMS[row.status]],
          ['পাঠিয়েছেন', (row) => person(row.sentById) ?? 'নিজে থেকে'],
          ['সময়', (row) => time(row.createdAt)],
        ]),
        sheet('SMS টেমপ্লেট', await tx.smsTemplate.findMany({ ...all, where: { firmId, removedAt: null } }), [
          ['শিরোনাম', (row) => row.title],
          ['লেখা', (row) => row.text],
        ]),
        sheet('কার্যক্রম', await tx.activityLog.findMany(all), [
          ['সময়', (row) => time(row.createdAt)],
          ['কে', (row) => person(row.actorId)],
          ['কাজের কোড', (row) => row.action],
          ['বিস্তারিত', (row) => (Object.keys(row.metadata as object).length ? JSON.stringify(row.metadata) : null)],
        ]),
      ];
    },
    { isolationLevel: 'RepeatableRead', timeout: 60_000 },
  );
  return toXlsx(sheets);
}
