import { withFirm, withSystem } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/app-error.js';
import { addDays, fromDbDate, hourInDhaka, toDbDate, todayInDhaka } from '../../utils/dhaka-time.js';
import { sms, smsParts, SmsRejected } from '../../utils/sms.js';
import { assertFeature, consumeMonthly, loadEntitlements } from '../entitlement/entitlement.service.js';
import { reminderText } from './reminder.text.js';

/**
 * Hours in Dhaka when a client may be disturbed. Chambers sit in the evening, after court, and write the diary then,
 * so a date entered at 8 pm must still go out. A server that was down catches up inside these hours.
 */
const FROM_HOUR = 10;
const TO_HOUR = 21;
const MAX_ATTEMPTS = 3;
const MINUTE = 60_000;
/** Between two tries, and how long a message may stay SENDING before its result counts as unknown. */
const WAIT_MS = 10 * MINUTE;

export const isTooLate = (now = new Date()): boolean => hourInDhaka(now) >= TO_HOUR;
const isOpen = (now: Date): boolean => hourInDhaka(now) >= FROM_HOUR && !isTooLate(now);

export const tomorrowInDhaka = (now = new Date()): string => fromDbDate(addDays(toDbDate(todayInDhaka(now)), 1));

const needsReminder = (firmId: string, date: Date) =>
  ({
    firmId,
    date,
    status: 'SCHEDULED',
    case: { status: 'OPEN', client: { phone: { not: null }, smsAllowed: true } },
  }) satisfies Prisma.HearingWhereInput;

interface Claimed {
  id: string;
  phone: string;
  text: string;
}

/**
 * Takes one reminder, so that no other run sends it, and counts it against the monthly limit.
 * The hearing row is locked: if it was moved or cancelled a moment ago, nothing is sent.
 */
function claim(firmId: string, hearingId: string, date: Date, now: Date): Promise<Claimed | undefined> {
  return withFirm(firmId, async (tx) => {
    await tx.$queryRaw`SELECT id FROM hearings WHERE id = ${hearingId}::uuid AND firm_id = ${firmId}::uuid FOR NO KEY UPDATE`;
    const hearing = await tx.hearing.findFirst({
      where: { id: hearingId, ...needsReminder(firmId, date) },
      select: {
        case: {
          select: { number: true, year: true, courtLevel: true, courtName: true, client: { select: { phone: true } } },
        },
        firm: { select: { name: true, remindClients: true } },
      },
    });
    const phone = hearing?.case.client.phone;
    if (!hearing?.firm.remindClients || !phone) return undefined;

    const key = { firmId, hearingId, hearingDate: date };
    const before = await tx.smsMessage.findFirst({ where: key, select: { id: true, text: true, status: true, attempts: true, updatedAt: true } });
    if (!before) {
      const text = reminderText({ ...hearing.case, firmName: hearing.firm.name, date: fromDbDate(date) });
      const parts = smsParts(text);
      await consumeMonthly(tx, firmId, 'SMS', parts);
      const { id } = await tx.smsMessage.create({ data: { ...key, phone, text, parts }, select: { id: true } });
      return { id, phone, text };
    }
    const retry =
      before.status === 'FAILED' && before.attempts < MAX_ATTEMPTS && now.getTime() - before.updatedAt.getTime() >= WAIT_MS;
    if (!retry) return undefined;
    await tx.smsMessage.updateMany({
      where: { id: before.id, firmId },
      data: { status: 'SENDING', attempts: { increment: 1 }, phone },
    });
    return { id: before.id, phone, text: before.text };
  });
}

async function deliver(firmId: string, { id, phone, text }: Claimed): Promise<void> {
  let status: 'SENT' | 'FAILED' | 'UNKNOWN' = 'SENT';
  try {
    await sms.send(phone, text);
  } catch (error) {
    status = error instanceof SmsRejected ? 'FAILED' : 'UNKNOWN';
    logger.error({ err: error, smsId: id }, 'Reminder SMS failed');
  }
  await withFirm(firmId, (tx) => tx.smsMessage.updateMany({ where: { id, firmId }, data: { status } }));
}

async function remindFirm(firmId: string, date: Date, now: Date): Promise<void> {
  const hearings = await withFirm(firmId, async (tx) => {
    const entitlements = await loadEntitlements(tx, firmId);
    for (const key of ['COMMUNICATION', 'HEARINGS', 'SMS'] as const) assertFeature(entitlements, key, true);
    // Left behind by a server that stopped halfway.
    await tx.smsMessage.updateMany({
      where: { firmId, status: 'SENDING', updatedAt: { lt: new Date(now.getTime() - WAIT_MS) } },
      data: { status: 'UNKNOWN' },
    });
    const done = { hearingDate: date, OR: [{ status: { not: 'FAILED' } }, { attempts: { gte: MAX_ATTEMPTS } }] } satisfies Prisma.SmsMessageWhereInput;
    return tx.hearing.findMany({
      where: { ...needsReminder(firmId, date), smsMessages: { none: done } },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
  });
  for (const { id } of hearings) {
    const claimed = await claim(firmId, id, date, now);
    if (claimed) await deliver(firmId, claimed);
  }
}

/** Sends what is due. Safe to run often, and in several servers at once. */
export async function sendReminders(now = new Date()): Promise<void> {
  if (!isOpen(now)) return;
  const date = toDbDate(tomorrowInDhaka(now));
  const firms = await withSystem((tx) =>
    tx.firm.findMany({
      where: { status: 'ACTIVE', remindClients: true, hearings: { some: { date, status: 'SCHEDULED' } } },
      select: { id: true },
    }),
  );
  for (const { id } of firms) {
    try {
      await remindFirm(id, date, now);
    } catch (error) {
      // A locked feature, an ended subscription or a used-up limit is the firm's own state, not a fault.
      if (!(error instanceof AppError)) logger.error({ err: error, firmId: id }, 'Reminders stopped for a firm');
    }
  }
}

/** Looks every minute. Returns a function that stops it and waits for the message being sent. */
export function startReminders(): () => Promise<void> {
  let running: Promise<void> | undefined;
  const timer = setInterval(() => {
    running ??= sendReminders()
      .catch((error: unknown) => logger.error({ err: error }, 'Reminders failed'))
      .finally(() => {
        running = undefined;
      });
  }, MINUTE);
  return async () => {
    clearInterval(timer);
    await running;
  };
}
