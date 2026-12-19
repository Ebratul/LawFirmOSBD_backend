import { db } from '../../config/database.js';
import { GRACE_DAYS, TRIAL_DAYS } from '../../config/features.js';

/** What visitors may see before signing up: the trial, and the plans that are for sale. */
export async function getOffer() {
  const plans = await db.plan.findMany({
    // A plan without a price is not ready to be sold.
    where: { isActive: true, OR: [{ isTrial: true }, { monthlyPricePoisha: { gt: 0 } }] },
    select: {
      name: true,
      monthlyPricePoisha: true,
      isTrial: true,
      features: {
        where: { feature: { isActive: true } },
        select: { featureKey: true, limit: true },
        orderBy: { feature: { sortOrder: 'asc' } },
      },
    },
    orderBy: [{ monthlyPricePoisha: 'asc' }, { name: 'asc' }],
  });
  const shown = plans.map(({ features, ...plan }) => ({
    ...plan,
    features: features.map(({ featureKey, limit }) => ({ key: featureKey, limit })),
  }));
  return {
    trial: { days: TRIAL_DAYS, features: shown.find((plan) => plan.isTrial)?.features ?? [] },
    graceDays: GRACE_DAYS,
    plans: shown.filter((plan) => !plan.isTrial).map(({ name, monthlyPricePoisha, features }) => ({ name, monthlyPricePoisha, features })),
  };
}
