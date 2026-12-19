import { lockFirm, withFirm, type Tx } from '../../config/database.js';
import type { SmsStatus } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/app-error.js';
import { fromDbDate } from '../../utils/dhaka-time.js';
import { toSkipTake } from '../../utils/pagination.js';
import type { AuthContext } from '../../utils/request-context.js';
import { smsParts } from '../../utils/sms.js';
import { recordActivity } from '../activity/activity.service.js';
import { caseSummarySelect, findClientOf, toCaseSummary } from '../case/case.access.js';
import { consumeMonthly } from '../entitlement/entitlement.service.js';
import { personSelect, toPerson } from '../member/member.service.js';
import { deliver, statusOf, type Claimed } from './message.delivery.js';
import type { ListMessagesQuery, MessageInput } from './message.validation.js';

/** Every SMS to clients, newest first. A reminder has no sender. */
export function listMessages(firmId: string, { clientId, caseId, ...page }: ListMessagesQuery) {
  return withFirm(firmId, async (tx) => {
    const where = { firmId, ...(clientId && { clientId }), ...(caseId && { caseId }) };
    const messages = await tx.smsMessage.findMany({
      where,
      select: {
        id: true,
        phone: true,
        text: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        hearingDate: true,
        client: { select: { id: true, name: true } },
        case: { select: caseSummarySelect },
        sentBy: { select: personSelect },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...toSkipTake(page),
    });
    const items = messages.map(({ updatedAt, ...message }) => ({
      ...message,
      status: statusOf({ status: message.status, updatedAt }),
      hearingDate: message.hearingDate && fromDbDate(message.hearingDate),
      case: message.case && toCaseSummary(message.case),
      sentBy: toPerson(message.sentBy),
    }));
    return { items, total: await tx.smsMessage.count({ where }) };
  });
}

/** The name of the chamber is always last, so the client knows who wrote. */
const sign = (text: string, firmName: string): string => `${text}\n- ${firmName}`;

interface Saved {
  id: string;
  status: SmsStatus;
}

/** The message that this request already sent, if the answer got lost on the way back. */
async function findRepeat(tx: Tx, firmId: string, clientId: string, input: MessageInput): Promise<Saved | undefined> {
  const saved = await tx.smsMessage.findFirst({
    where: { firmId, requestId: input.requestId },
    select: { id: true, status: true, updatedAt: true, text: true, clientId: true, caseId: true },
  });
  if (!saved) return undefined;
  if (saved.clientId !== clientId || saved.caseId !== input.caseId || !saved.text.startsWith(`${input.text}\n- `)) {
    throw new AppError(409, 'MESSAGE_ALREADY_SENT', 'This message was already sent with another text');
  }
  return { id: saved.id, status: statusOf(saved) };
}

/** The result says whether the provider took it. It counts against the monthly limit in any case. */
export async function sendMessage(auth: AuthContext, input: MessageInput): Promise<Saved> {
  const { firmId, userId } = auth;
  const { caseId, requestId } = input;
  const step = await withFirm(firmId, async (tx): Promise<{ repeat: Saved } | { claimed: Claimed }> => {
    await lockFirm(tx, firmId);
    const { id: clientId, phone, smsAllowed } = await findClientOf(tx, firmId, input);
    const repeat = await findRepeat(tx, firmId, clientId, input);
    if (repeat) return { repeat };
    if (!phone) throw new AppError(409, 'CLIENT_HAS_NO_PHONE', 'This client has no phone number');
    if (!smsAllowed) throw new AppError(409, 'SMS_NOT_ALLOWED', 'This client does not want SMS');

    const firm = await tx.firm.findUniqueOrThrow({ where: { id: firmId }, select: { name: true } });
    const text = sign(input.text, firm.name);
    const parts = smsParts(text);
    await consumeMonthly(tx, firmId, 'SMS', parts);
    const { id } = await tx.smsMessage.create({
      data: { firmId, clientId, caseId, requestId, sentById: userId, phone, text, parts },
      select: { id: true },
    });
    await recordActivity(tx, { firmId, actorId: userId, action: 'sms.sent', entityType: 'client', entityId: clientId });
    return { claimed: { id, phone, text } };
  });
  if ('repeat' in step) return step.repeat;
  return { id: step.claimed.id, status: await deliver(firmId, step.claimed) };
}
