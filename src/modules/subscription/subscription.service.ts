import { withFirm, type Tx } from '../../config/database.js';
import { TRIAL_DAYS } from '../../config/features.js';
import { addDays } from '../../utils/dhaka-time.js';
import { loadEntitlements } from '../entitlement/entitlement.service.js';

export const getSubscription = (firmId: string) => withFirm(firmId, (tx) => loadEntitlements(tx, firmId));

/** Call while creating a firm. A trial has no grace period. */
export async function startTrial(tx: Tx, firmId: string): Promise<void> {
  const plan = await tx.plan.findFirstOrThrow({ where: { isTrial: true }, select: { id: true } });
  const now = new Date();
  const end = addDays(now, TRIAL_DAYS);
  await tx.subscription.create({
    data: { firmId, planId: plan.id, startsAt: now, periodEnd: end, graceEndsAt: end },
  });
}
