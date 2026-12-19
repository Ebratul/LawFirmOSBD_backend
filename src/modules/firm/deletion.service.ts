import { lockFirm, withFirm } from '../../config/database.js';
import { AppError } from '../../utils/app-error.js';
import { todayInDhaka } from '../../utils/dhaka-time.js';
import type { AuthContext } from '../../utils/request-context.js';
import { sendSms } from '../../utils/sms.js';
import { recordActivity } from '../activity/activity.service.js';
import { checkPassword } from '../auth/auth.service.js';
import { deletionDue } from './firm.access.js';
import type { RequestDeletionInput } from './firm.validation.js';

/** Every owner gets an SMS, in case one of them is not who they seem to be. */
export async function requestDeletion(auth: AuthContext, { password, firmName }: RequestDeletionInput): Promise<{ deletionDueAt: Date }> {
  const { firmId, userId } = auth;
  await checkPassword(userId, password);
  const { deletionDueAt, owners, name } = await withFirm(firmId, async (tx) => {
    await lockFirm(tx, firmId);
    const firm = await tx.firm.findUniqueOrThrow({ where: { id: firmId }, select: { name: true, deletionDueAt: true } });
    if (firm.name !== firmName) throw new AppError(400, 'WRONG_FIRM_NAME', 'The name of the firm does not match');
    if (firm.deletionDueAt) throw new AppError(409, 'DELETION_PENDING', 'The firm is already going to be deleted');
    const deletionDueAt = deletionDue();
    await tx.firm.update({ where: { id: firmId }, data: { deletionDueAt } });
    await recordActivity(tx, { firmId, actorId: userId, action: 'firm.deletion_requested', entityType: 'firm', entityId: firmId });
    const owners = await tx.firmMember.findMany({
      where: { firmId, role: 'OWNER', status: 'ACTIVE' },
      select: { user: { select: { phone: true } } },
    });
    return { deletionDueAt, owners, name: firm.name };
  });
  const day = todayInDhaka(deletionDueAt).split('-').reverse().join('/');
  for (const { user } of owners) {
    sendSms(user.phone, `LawFirmOSBD: ${name}-এর সব তথ্য ${day} তারিখের পরে মুছে যাবে। না চাইলে তার আগে লগইন করে বাতিল করুন।`);
  }
  return { deletionDueAt };
}

/** Any owner can stop it, without a password: this only keeps things as they are. Safe to send twice. */
export function cancelDeletion({ firmId, userId }: AuthContext): Promise<void> {
  return withFirm(firmId, async (tx) => {
    const { count } = await tx.firm.updateMany({
      where: { id: firmId, deletionDueAt: { gt: new Date() } },
      data: { deletionDueAt: null },
    });
    if (count === 0) return;
    await recordActivity(tx, { firmId, actorId: userId, action: 'firm.deletion_cancelled', entityType: 'firm', entityId: firmId });
  });
}
