import { withFirm } from '../../config/database.js';
import { fromDbDate, toDbDate } from '../../utils/dhaka-time.js';
import { toSkipTake } from '../../utils/pagination.js';
import type { AuthContext } from '../../utils/request-context.js';
import { smsParts } from '../../utils/sms.js';
import { recordActivity } from '../activity/activity.service.js';
import { caseSummarySelect, toCaseSummary } from '../case/case.access.js';
import { loadEntitlements } from '../entitlement/entitlement.service.js';
import { isTooLate, tomorrowInDhaka } from './reminder.job.js';
import { reminderText } from './reminder.text.js';
import type { ListQuery } from './reminder.validation.js';

export function getSettings(firmId: string) {
  return withFirm(firmId, async (tx) => {
    const firm = await tx.firm.findUniqueOrThrow({ where: { id: firmId }, select: { name: true, remindClients: true } });
    const sample = reminderText({
      firmName: firm.name,
      date: tomorrowInDhaka(),
      number: '123',
      year: 2026,
      courtLevel: 'JUDGE_COURT',
      courtName: null,
    });
    const allowance = (await loadEntitlements(tx, firmId)).features.find(({ key }) => key === 'SMS');
    return {
      enabled: firm.remindClients,
      sms: { enabled: allowance?.enabled ?? false, used: allowance?.used ?? 0, limit: allowance?.limit ?? null },
      /** What a client will read, with a made-up case. */
      sample,
      /** How much of the monthly limit one such message takes. */
      sampleParts: smsParts(sample),
    };
  });
}

/** Safe to send twice. */
export function setEnabled({ firmId, userId }: AuthContext, enabled: boolean): Promise<void> {
  return withFirm(firmId, async (tx) => {
    const { count } = await tx.firm.updateMany({
      where: { id: firmId, remindClients: !enabled },
      data: { remindClients: enabled },
    });
    if (count === 0) return;
    await recordActivity(tx, {
      firmId,
      actorId: userId,
      action: enabled ? 'reminders.on' : 'reminders.off',
      entityType: 'firm',
      entityId: firmId,
    });
  });
}

/** Tomorrow's hearings, and whether each client gets an SMS. The phone is for calling the ones who do not. */
export function listTomorrow(firmId: string, query: ListQuery) {
  return withFirm(firmId, async (tx) => {
    const date = toDbDate(tomorrowInDhaka());
    const where = { firmId, date, status: 'SCHEDULED' } as const;
    const { remindClients } = await tx.firm.findUniqueOrThrow({ where: { id: firmId }, select: { remindClients: true } });
    const hearings = await tx.hearing.findMany({
      where,
      select: {
        id: true,
        case: {
          select: { ...caseSummarySelect, client: { select: { id: true, name: true, phone: true, smsAllowed: true } } },
        },
        smsMessages: { where: { firmId, hearingDate: date }, select: { status: true } },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      ...toSkipTake(query),
    });
    const items = hearings.map(({ id, smsMessages: [message], case: legalCase }) => {
      const { smsAllowed, ...client } = legalCase.client;
      const state =
        message?.status ??
        (!remindClients ? 'OFF' : !client.phone ? 'NO_PHONE' : !smsAllowed ? 'NOT_ALLOWED' : isTooLate() ? 'TOO_LATE' : 'WAITING');
      return { id, state, case: { ...toCaseSummary(legalCase), client } };
    });
    return { items, total: await tx.hearing.count({ where }) };
  });
}

/** Everything that was sent, newest first. */
export function listMessages(firmId: string, query: ListQuery) {
  return withFirm(firmId, async (tx) => {
    const messages = await tx.smsMessage.findMany({
      where: { firmId },
      select: {
        id: true,
        phone: true,
        text: true,
        status: true,
        createdAt: true,
        hearingDate: true,
        hearing: { select: { case: { select: caseSummarySelect } } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...toSkipTake(query),
    });
    const items = messages.map(({ hearing, ...message }) => ({
      ...message,
      hearingDate: fromDbDate(message.hearingDate),
      case: toCaseSummary(hearing.case),
    }));
    return { items, total: await tx.smsMessage.count({ where: { firmId } }) };
  });
}
