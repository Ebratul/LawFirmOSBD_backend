import { withPlatform, type Tx } from '../../../config/database.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { AppError } from '../../../utils/app-error.js';
import { recordAudit } from '../audit/admin-audit.service.js';
import type { PlanInput } from './admin-plan.validation.js';

export function listPlans() {
  return withPlatform(async (tx) => {
    const plans = await tx.plan.findMany({
      select: {
        id: true,
        name: true,
        monthlyPricePoisha: true,
        isActive: true,
        isTrial: true,
        features: { select: { featureKey: true, limit: true } },
        _count: { select: { subscriptions: true } },
      },
      orderBy: [{ isTrial: 'desc' }, { monthlyPricePoisha: 'asc' }, { createdAt: 'asc' }, { name: 'asc' }],
    });
    return plans.map(({ features, _count, ...plan }) => ({
      ...plan,
      firmCount: _count.subscriptions,
      features: features.map(({ featureKey, limit }) => ({ key: featureKey, limit })),
    }));
  });
}

async function saveFeatures(tx: Tx, planId: string, features: PlanInput['features']): Promise<void> {
  const switches = await tx.feature.findMany({ where: { kind: 'SWITCH' }, select: { key: true } });
  const isSwitch = (key: string) => switches.some((feature) => feature.key === key);
  await tx.planFeature.deleteMany({ where: { planId } });
  await tx.planFeature.createMany({
    data: features.map(({ key, limit }) => ({ planId, featureKey: key, limit: isSwitch(key) ? null : limit })),
  });
}

async function nameIsUnique<T>(task: Promise<T>): Promise<T> {
  try {
    return await task;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(409, 'PLAN_NAME_TAKEN', 'Another plan has this name');
    }
    throw error;
  }
}

export function createPlan(adminId: string, { features, ...data }: PlanInput): Promise<{ id: string }> {
  return nameIsUnique(
    withPlatform(async (tx) => {
      const plan = await tx.plan.create({ data, select: { id: true } });
      await saveFeatures(tx, plan.id, features);
      await recordAudit(tx, { adminId, action: 'plan.created', metadata: { plan: data.name } });
      return plan;
    }),
  );
}

/** Replaces the plan. Firms on it get the new features and limits at once. */
export function updatePlan(adminId: string, planId: string, { features, ...data }: PlanInput): Promise<void> {
  return nameIsUnique(
    withPlatform(async (tx) => {
      const [plan] = await tx.$queryRaw<{ is_trial: boolean }[]>`
        SELECT is_trial FROM plans WHERE id = ${planId}::uuid FOR UPDATE`;
      if (!plan) throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
      if (plan.is_trial && !data.isActive) {
        throw new AppError(409, 'TRIAL_PLAN_REQUIRED', 'New firms need the trial plan, so it must stay active');
      }
      await tx.plan.update({ where: { id: planId }, data });
      await saveFeatures(tx, planId, features);
      await recordAudit(tx, { adminId, action: 'plan.updated', metadata: { plan: data.name } });
    }),
  );
}
