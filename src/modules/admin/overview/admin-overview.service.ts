import { withPlatform } from '../../../config/database.js';
import { addDays, currentMonth } from '../../../utils/dhaka-time.js';
import { whereStatus } from '../../entitlement/entitlement.service.js';

/** Every number comes from the same moment (RepeatableRead), so they always add up. */
export function getOverview() {
  return withPlatform(async (tx) => {
    const now = new Date();
    const open = { firm: { status: 'ACTIVE' as const } };
    const countStatus = (status: Parameters<typeof whereStatus>[0]) =>
      tx.subscription.count({ where: { ...whereStatus(status, now), ...open } });

    const paying = await tx.subscription.findMany({
      where: { ...whereStatus('ACTIVE', now), ...open },
      select: { plan: { select: { monthlyPricePoisha: true } } },
    });
    const usage = await tx.usageCounter.groupBy({
      by: ['featureKey'],
      where: { month: currentMonth(now) },
      _sum: { used: true },
    });
    const usedThisMonth = (key: string) => usage.find((item) => item.featureKey === key)?._sum.used ?? 0;

    return {
      firms: {
        total: await tx.firm.count(),
        trial: await countStatus('TRIAL'),
        active: paying.length,
        grace: await countStatus('GRACE'),
        expired: await countStatus('EXPIRED'),
        suspended: await tx.firm.count({ where: { status: 'SUSPENDED' } }),
      },
      /** The sum of plan prices, not money received. */
      expectedMonthlyPoisha: paying.reduce((sum, { plan }) => sum + plan.monthlyPricePoisha, 0),
      usage: { sms: usedThisMonth('SMS'), aiRequests: usedThisMonth('AI_REQUESTS') },
      endingSoon: (
        await tx.subscription.findMany({
          where: { ...open, periodEnd: { gte: now, lte: addDays(now, 7) } },
          select: { periodEnd: true, plan: { select: { name: true } }, firm: { select: { id: true, name: true } } },
          orderBy: { periodEnd: 'asc' },
          take: 10,
        })
      ).map(({ firm, plan, periodEnd }) => ({ ...firm, planName: plan.name, periodEnd })),
    };
  }, { isolationLevel: 'RepeatableRead' });
}
