import type { CaseOutcome, PaymentMethod } from '../../generated/prisma/client.js';

interface Person {
  userId: string;
  name: string;
}

export interface WorkSummary {
  /** Null when the firm does not have the feature HEARINGS. */
  hearings: {
    held: number;
    adjourned: number;
    /** The day has passed, but nobody wrote what happened. */
    noResult: number;
    /** Today or later. */
    upcoming: number;
  } | null;
  /** By the day the case was written here, which can be long after it was filed. */
  casesAdded: number;
  clientsAdded: number;
  casesClosed: number;
  outcomes: { outcome: CaseOutcome; count: number }[];
}

/** Cancelled fees and payments are left out. */
export interface MoneySummary {
  receivedPoisha: number;
  agreedPoisha: number;
  methods: { method: PaymentMethod; count: number; amountPoisha: number }[];
  receivers: { person: Person; count: number; amountPoisha: number }[];
}

export interface MonthSummary {
  /** "YYYY-MM" */
  month: string;
  /** Null when the firm does not have the feature CASES. */
  work: WorkSummary | null;
  /** Null for a person without `fee:read`, or a firm without the feature FEES. */
  money: MoneySummary | null;
}
