import type { FeatureKind } from '../../generated/prisma/client.js';

/** TRIAL and ACTIVE: normal. GRACE: normal, with a warning. EXPIRED: reading only. */
export type SubscriptionStatus = 'TRIAL' | 'ACTIVE' | 'GRACE' | 'EXPIRED';

export interface FeatureAccess {
  key: string;
  kind: FeatureKind;
  enabled: boolean;
  /** Null means no limit. */
  limit: number | null;
  /** Null for a SWITCH. */
  used: number | null;
  source: 'PLAN' | 'OVERRIDE' | 'SWITCHED_OFF';
}

export interface Entitlements {
  status: SubscriptionStatus;
  plan: { id: string; name: string; monthlyPricePoisha: number } | null;
  periodEnd: Date | null;
  graceEndsAt: Date | null;
  features: FeatureAccess[];
}
