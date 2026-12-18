import { describe, expect, it } from 'vitest';
import { subscriptionStatus } from '../../src/modules/entitlement/entitlement.service.js';
import { currentMonth, endOfDay } from '../../src/utils/dhaka-time.js';

const dates = { periodEnd: new Date('2027-01-10T00:00:00Z'), graceEndsAt: new Date('2027-01-17T00:00:00Z') };
const paid = { ...dates, plan: { isTrial: false } };

describe('subscriptionStatus', () => {
  it.each([
    ['2027-01-09T00:00:00Z', 'ACTIVE'],
    ['2027-01-10T00:00:00Z', 'ACTIVE'],
    ['2027-01-10T00:00:01Z', 'GRACE'],
    ['2027-01-17T00:00:00Z', 'GRACE'],
    ['2027-01-17T00:00:01Z', 'EXPIRED'],
  ])('at %s is %s', (now, status) => {
    expect(subscriptionStatus(paid, new Date(now))).toBe(status);
  });

  it('is TRIAL on the trial plan and EXPIRED without a subscription', () => {
    const now = new Date('2027-01-01T00:00:00Z');
    expect(subscriptionStatus({ ...dates, plan: { isTrial: true } }, now)).toBe('TRIAL');
    expect(subscriptionStatus(null, now)).toBe('EXPIRED');
  });
});

describe('Dhaka time', () => {
  it('starts a new month at midnight in Dhaka, not in UTC', () => {
    expect(currentMonth(new Date('2026-12-31T17:59:59Z')).toISOString()).toContain('2026-12-01');
    expect(currentMonth(new Date('2026-12-31T18:00:00Z')).toISOString()).toContain('2027-01-01');
  });

  it('ends a day at 23:59:59 in Dhaka', () => {
    expect(endOfDay('2027-01-31').toISOString()).toBe('2027-01-31T17:59:59.999Z');
  });
});
