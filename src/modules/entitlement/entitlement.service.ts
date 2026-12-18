import type { Tx } from '../../config/database.js';
import type { FeatureKey, MonthlyFeature } from '../../config/features.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/app-error.js';
import { currentMonth } from '../../utils/dhaka-time.js';
import type { Entitlements, FeatureAccess, SubscriptionStatus } from './entitlement.interface.js';

interface SubscriptionDates {
  periodEnd: Date;
  graceEndsAt: Date;
  plan: { isTrial: boolean };
}

const MB = 1024 * 1024;

export function subscriptionStatus(
  subscription: SubscriptionDates | null,
  now = new Date(),
): SubscriptionStatus {
  if (!subscription || now > subscription.graceEndsAt) return 'EXPIRED';
  if (now > subscription.periodEnd) return 'GRACE';
  return subscription.plan.isTrial ? 'TRIAL' : 'ACTIVE';
}

/** The same rules as `subscriptionStatus`, as a database filter. Keep the two in step. */
export function whereStatus(status: SubscriptionStatus, now = new Date()): Prisma.SubscriptionWhereInput {
  switch (status) {
    case 'TRIAL':
      return { periodEnd: { gte: now }, plan: { isTrial: true } };
    case 'ACTIVE':
      return { periodEnd: { gte: now }, plan: { isTrial: false } };
    case 'GRACE':
      return { periodEnd: { lt: now }, graceEndsAt: { gte: now } };
    case 'EXPIRED':
      return { graceEndsAt: { lt: now } };
  }
}

/** A database function, so the Super Admin can see the total without being able to read documents. */
async function storageBytes(tx: Tx, firmId: string): Promise<number> {
  const rows = await tx.$queryRaw<{ bytes: bigint }[]>`SELECT firm_storage_bytes(${firmId}::uuid) AS bytes`;
  return Number(rows[0]?.bytes ?? 0);
}

/**
 * Answers "what can this firm use, and how much is left?" for every feature.
 * Order: switched off everywhere, then a valid override, then the plan. Otherwise off.
 */
export async function loadEntitlements(tx: Tx, firmId: string): Promise<Entitlements> {
  const now = new Date();
  const subscription = await tx.subscription.findUnique({
    where: { firmId },
    include: { plan: { include: { features: true } } },
  });
  const features = await tx.feature.findMany({ orderBy: { sortOrder: 'asc' } });
  const overrides = await tx.firmFeatureOverride.findMany({
    where: { firmId, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
  });
  const counters = await tx.usageCounter.findMany({ where: { firmId, month: currentMonth(now) } });
  const members = await tx.firmMember.count({ where: { firmId, status: 'ACTIVE' } });

  const storedBytes = await storageBytes(tx, firmId);

  const usedOf = ({ key, kind }: { key: string; kind: string }): number | null => {
    if (kind === 'SWITCH') return null;
    if (key === 'TEAM_MEMBERS') return members;
    if (key === 'STORAGE_MB') return Math.ceil(storedBytes / MB);
    return counters.find((counter) => counter.featureKey === key)?.used ?? 0;
  };

  return {
    status: subscriptionStatus(subscription, now),
    plan: subscription && {
      id: subscription.plan.id,
      name: subscription.plan.name,
      monthlyPricePoisha: subscription.plan.monthlyPricePoisha,
    },
    periodEnd: subscription?.periodEnd ?? null,
    graceEndsAt: subscription?.graceEndsAt ?? null,
    features: features.map((feature): FeatureAccess => {
      const base = { key: feature.key, kind: feature.kind, used: usedOf(feature) };
      if (!feature.isActive) return { ...base, enabled: false, limit: null, source: 'SWITCHED_OFF' };
      const override = overrides.find((item) => item.featureKey === feature.key);
      if (override) return { ...base, enabled: override.enabled, limit: override.limit, source: 'OVERRIDE' };
      const included = subscription?.plan.features.find((item) => item.featureKey === feature.key);
      return { ...base, enabled: included !== undefined, limit: included?.limit ?? null, source: 'PLAN' };
    }),
  };
}

/** Throws unless the firm may use the feature now. Reading stays open after the subscription ends. */
export function assertFeature(entitlements: Entitlements, key: FeatureKey, writing: boolean): FeatureAccess {
  const feature = entitlements.features.find((item) => item.key === key);
  if (!feature?.enabled) {
    throw new AppError(403, 'FEATURE_LOCKED', 'This feature is not part of your subscription');
  }
  if (writing && entitlements.status === 'EXPIRED') {
    throw new AppError(403, 'SUBSCRIPTION_EXPIRED', 'Your subscription has ended. You can still read your data');
  }
  return feature;
}

/**
 * Makes sure the team has room for one more. `reserved` counts invitations still waiting.
 * Lock the firm row first, so two people cannot take the last place together.
 */
export async function assertTeamRoom(tx: Tx, firmId: string, reserved = 0): Promise<void> {
  const { limit, used } = assertFeature(await loadEntitlements(tx, firmId), 'TEAM_MEMBERS', true);
  if (limit !== null && (used ?? 0) + reserved >= limit) {
    throw new AppError(409, 'LIMIT_REACHED', 'Your plan has no room for another team member');
  }
}

/** Makes sure a file fits. Lock the firm row first, so two uploads cannot take the last space together. */
export async function assertStorageRoom(tx: Tx, firmId: string, bytes: number): Promise<void> {
  const { limit } = assertFeature(await loadEntitlements(tx, firmId), 'STORAGE_MB', true);
  if (limit !== null && (await storageBytes(tx, firmId)) + bytes > limit * MB) {
    throw new AppError(409, 'STORAGE_FULL', 'Your plan has no space for this file');
  }
}

/** Uses up part of a monthly limit, or throws. One statement, so parallel requests cannot pass the limit. */
export async function consumeMonthly(tx: Tx, firmId: string, key: MonthlyFeature, amount = 1): Promise<void> {
  const { limit } = assertFeature(await loadEntitlements(tx, firmId), key, true);
  const month = currentMonth();
  const rows = await tx.$queryRaw<{ used: number }[]>`
    INSERT INTO usage_counters (firm_id, feature_key, month, used)
    SELECT ${firmId}::uuid, ${key}, ${month}::date, ${amount}::int
    WHERE ${limit}::int IS NULL OR ${amount}::int <= ${limit}::int
    ON CONFLICT (firm_id, feature_key, month)
    DO UPDATE SET used = usage_counters.used + ${amount}::int
    WHERE ${limit}::int IS NULL OR usage_counters.used + ${amount}::int <= ${limit}::int
    RETURNING used`;
  if (rows.length === 0) {
    throw new AppError(429, 'QUOTA_REACHED', 'You have used all of this month’s allowance');
  }
}
