import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Browser, signInAdmin } from '../helpers.js';

interface Offer {
  trial: { days: number; features: { key: string; limit: number | null }[] };
  graceDays: number;
  plans: { name: string; monthlyPricePoisha: number; features: { key: string; limit: number | null }[] }[];
}
const offer = async (): Promise<Offer> => {
  const res = await new Browser().send('get', '/plans');
  expect(res.status).toBe(200);
  return res.body.data;
};

describe('the prices for visitors', () => {
  it('shows a plan that is for sale, without a login, and nothing internal', async () => {
    const { browser } = await signInAdmin();
    const name = `Public ${randomUUID().slice(0, 8)}`;
    await browser.send('post', '/admin/plans', {
      name, monthlyPricePoisha: 123_400, isActive: true, features: [{ key: 'SMS', limit: 50 }, { key: 'CLIENTS', limit: null }],
    });
    expect((await offer()).plans.find((plan) => plan.name === name)).toEqual({
      name, monthlyPricePoisha: 123_400, features: [{ key: 'CLIENTS', limit: null }, { key: 'SMS', limit: 50 }],
    });
  });

  it('hides a plan that is off or has no price', async () => {
    const { browser } = await signInAdmin();
    const id = randomUUID().slice(0, 8);
    const features = [{ key: 'CLIENTS', limit: null }];
    for (const plan of [
      { name: `Off ${id}`, monthlyPricePoisha: 100_000, isActive: false, features },
      { name: `Unpriced ${id}`, monthlyPricePoisha: 0, isActive: true, features },
    ]) {
      expect((await browser.send('post', '/admin/plans', plan)).status).toBe(201);
    }
    expect((await offer()).plans.filter((plan) => plan.name.endsWith(id))).toEqual([]);
  });

  it('describes the trial apart from the plans', async () => {
    const { trial, graceDays, plans } = await offer();
    expect(trial.days).toBe(14);
    expect(graceDays).toBe(7);
    expect(trial.features).toContainEqual({ key: 'SMS', limit: 30 });
    expect(plans.every((plan) => plan.monthlyPricePoisha > 0)).toBe(true);
  });
});
