import { withFirm } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import type { SmsStatus } from '../../generated/prisma/client.js';
import { sms, SmsRejected } from '../../utils/sms.js';

/** A message saved as SENDING. Only who saved it may send it. */
export interface Claimed {
  id: string;
  phone: string;
  text: string;
}

/** Sends a saved message and writes down the result. Call it after the transaction that saved the message. */
export async function deliver(firmId: string, { id, phone, text }: Claimed): Promise<SmsStatus> {
  let status: SmsStatus = 'SENT';
  try {
    await sms.send(phone, text);
  } catch (error) {
    status = error instanceof SmsRejected ? 'FAILED' : 'UNKNOWN';
    logger.error({ err: error, smsId: id }, 'SMS to a client failed');
  }
  await withFirm(firmId, (tx) => tx.smsMessage.updateMany({ where: { id, firmId }, data: { status } }));
  return status;
}

const MAX_SENDING_MS = 10 * 60_000;

/** A message that stays SENDING was left behind by a server that stopped halfway. Nobody knows if it arrived. */
export const statusOf = ({ status, updatedAt }: { status: SmsStatus; updatedAt: Date }, now = Date.now()): SmsStatus =>
  status === 'SENDING' && now - updatedAt.getTime() > MAX_SENDING_MS ? 'UNKNOWN' : status;
