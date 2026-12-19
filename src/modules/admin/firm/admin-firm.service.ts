import { lockFirm, withPlatform, type Tx } from '../../../config/database.js';
import { GRACE_DAYS } from '../../../config/features.js';
import type { Prisma } from '../../../generated/prisma/client.js';
import { AppError } from '../../../utils/app-error.js';
import { addDays, endOfDay } from '../../../utils/dhaka-time.js';
import { toSkipTake } from '../../../utils/pagination.js';
import { phoneSearch } from '../../../utils/phone.js';
import { loadEntitlements, subscriptionStatus, whereStatus } from '../../entitlement/entitlement.service.js';
import { deletionDue } from '../../firm/firm.access.js';
import { recordAudit } from '../audit/admin-audit.service.js';
import type {
  ListFirmsQuery,
  OverrideParams,
  SetOverrideInput,
  SetSubscriptionInput,
  UpdateFirmInput,
} from './admin-firm.validation.js';

function firmFilter({ search, status }: ListFirmsQuery): Prisma.FirmWhereInput {
  const filter: Prisma.FirmWhereInput = {};
  if (status === 'SUSPENDED') filter.status = 'SUSPENDED';
  else if (status) Object.assign(filter, { status: 'ACTIVE', subscription: whereStatus(status) });
  if (search) {
    const phone = phoneSearch(search);
    filter.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { members: { some: { user: { name: { contains: search, mode: 'insensitive' } } } } },
      ...(phone ? [{ members: { some: { user: { phone: { contains: phone } } } } }] : []),
    ];
  }
  return filter;
}

export function listFirms(query: ListFirmsQuery) {
  return withPlatform(async (tx) => {
    const where = firmFilter(query);
    const firms = await tx.firm.findMany({
      where,
      select: {
        id: true,
        name: true,
        status: true,
        createdAt: true,
        subscription: { select: { periodEnd: true, graceEndsAt: true, plan: { select: { name: true, isTrial: true } } } },
        _count: { select: { members: { where: { status: 'ACTIVE' } } } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...toSkipTake(query),
    });
    const items = firms.map(({ subscription, _count, ...firm }) => ({
      ...firm,
      memberCount: _count.members,
      planName: subscription?.plan.name ?? null,
      periodEnd: subscription?.periodEnd ?? null,
      subscriptionStatus: subscriptionStatus(subscription),
    }));
    return { items, total: await tx.firm.count({ where }) };
  });
}

async function findFirm(tx: Tx, firmId: string) {
  const firm = await tx.firm.findUnique({
    where: { id: firmId },
    select: { id: true, name: true, status: true, createdAt: true, deletionDueAt: true },
  });
  if (!firm) throw new AppError(404, 'FIRM_NOT_FOUND', 'Firm not found');
  return firm;
}

export function getFirm(firmId: string) {
  return withPlatform(async (tx) => {
    const firm = await findFirm(tx, firmId);
    const owners = await tx.firmMember.findMany({
      where: { firmId, role: 'OWNER', status: 'ACTIVE' },
      select: { user: { select: { name: true, phone: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const overrides = await tx.firmFeatureOverride.findMany({
      where: { firmId },
      select: { featureKey: true, enabled: true, limit: true, expiresAt: true, reason: true },
    });
    return {
      ...firm,
      owners: owners.map((owner) => owner.user),
      overrides,
      entitlements: await loadEntitlements(tx, firmId),
    };
  });
}

/** Sessions stop working at once, because every request checks the firm's status. */
export function updateFirm(adminId: string, firmId: string, { status, reason }: UpdateFirmInput) {
  return withPlatform(async (tx) => {
    await lockFirm(tx, firmId);
    const before = await findFirm(tx, firmId);
    if (before.status !== status) {
      // Nobody could cancel a deletion while the firm was suspended, so the waiting time starts again.
      const restart = status === 'ACTIVE' && before.deletionDueAt !== null;
      await tx.firm.update({ where: { id: firmId }, data: { status, ...(restart && { deletionDueAt: deletionDue() }) } });
      await recordAudit(tx, {
        adminId,
        firmId,
        action: status === 'SUSPENDED' ? 'firm.suspended' : 'firm.activated',
        metadata: { firm: before.name, reason },
      });
    }
    return { ...before, status };
  });
}

export function setSubscription(adminId: string, firmId: string, input: SetSubscriptionInput): Promise<void> {
  return withPlatform(async (tx) => {
    await lockFirm(tx, firmId);
    const firm = await findFirm(tx, firmId);
    const current = await tx.subscription.findUnique({ where: { firmId } });
    const plan = await tx.plan.findUnique({ where: { id: input.planId } });
    if (!plan || (!plan.isActive && current?.planId !== plan.id)) {
      throw new AppError(409, 'PLAN_NOT_AVAILABLE', 'This plan is not active');
    }
    const now = new Date();
    const periodEnd = endOfDay(input.periodEnd);
    if (periodEnd <= now) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [
        { path: 'body.periodEnd', message: 'The date must be today or later' },
      ]);
    }
    const data = {
      planId: plan.id,
      periodEnd,
      graceEndsAt: plan.isTrial ? periodEnd : addDays(periodEnd, GRACE_DAYS),
      // A renewal of the same plan keeps its first day.
      ...(current?.planId !== plan.id && { startsAt: now }),
    };
    await tx.subscription.upsert({ where: { firmId }, create: { firmId, startsAt: now, ...data }, update: data });
    await recordAudit(tx, {
      adminId,
      firmId,
      action: 'subscription.changed',
      metadata: { firm: firm.name, plan: plan.name, periodEnd: input.periodEnd, reason: input.note },
    });
  });
}

export function setOverride(adminId: string, { firmId, key }: OverrideParams, input: SetOverrideInput): Promise<void> {
  return withPlatform(async (tx) => {
    const firm = await findFirm(tx, firmId);
    const feature = await tx.feature.findUniqueOrThrow({ where: { key } });
    const data = {
      enabled: input.enabled,
      limit: feature.kind === 'SWITCH' || !input.enabled ? null : input.limit,
      expiresAt: input.expiresOn ? endOfDay(input.expiresOn) : null,
      reason: input.reason,
      setById: adminId,
    };
    await tx.firmFeatureOverride.upsert({
      where: { firmId_featureKey: { firmId, featureKey: key } },
      create: { firmId, featureKey: key, ...data },
      update: data,
    });
    await recordAudit(tx, {
      adminId,
      firmId,
      action: 'override.set',
      metadata: { firm: firm.name, feature: key, enabled: String(input.enabled), reason: input.reason },
    });
  });
}

export function removeOverride(adminId: string, { firmId, key }: OverrideParams): Promise<void> {
  return withPlatform(async (tx) => {
    const firm = await findFirm(tx, firmId);
    const { count } = await tx.firmFeatureOverride.deleteMany({ where: { firmId, featureKey: key } });
    if (count === 0) return;
    await recordAudit(tx, {
      adminId,
      firmId,
      action: 'override.removed',
      metadata: { firm: firm.name, feature: key },
    });
  });
}
