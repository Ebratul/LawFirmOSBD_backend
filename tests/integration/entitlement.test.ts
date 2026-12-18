import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { withFirm } from '../../src/config/database.js';
import type { FeatureKey } from '../../src/config/features.js';
import { authenticate } from '../../src/middlewares/authenticate.js';
import { errorHandler } from '../../src/middlewares/error-handler.js';
import { requireFeature } from '../../src/middlewares/require-feature.js';
import { consumeMonthly } from '../../src/modules/entitlement/entitlement.service.js';
import { addMember, Browser, firmIdOf, lastInviteToken, newPhone, ownerDb, PASSWORD, signInAdmin, signUp } from '../helpers.js';

let admin: Browser;
beforeAll(async () => {
  admin = (await signInAdmin()).browser;
});

/** Stands in for a business module until the first one exists. */
const gated = express();
gated.use(cookieParser(), authenticate);
for (const key of ['CASES', 'AI_DOCUMENT_QA'] satisfies FeatureKey[]) {
  gated.all(`/${key}`, requireFeature(key), (_req, res) => {
    res.json({ ok: true });
  });
}
gated.use(errorHandler);

const use = async (browser: Browser, key: FeatureKey, method: 'get' | 'post' = 'get') => {
  const res = await request(gated)[method](`/${key}`).set('Cookie', browser.cookie!);
  return res.status === 200 ? 'ok' : (res.body.error.code as string);
};

const override = (firmId: string, key: FeatureKey, body: object) =>
  admin.send('put', `/admin/firms/${firmId}/features/${key}`, { reason: 'test', ...body });

const endSubscription = (firmId: string, periodEnd: Date, graceEndsAt: Date) =>
  ownerDb.subscription.update({ where: { firmId }, data: { startsAt: new Date(0), periodEnd, graceEndsAt } });

const YESTERDAY = new Date(Date.now() - 24 * 60 * 60_000);
const TOMORROW = new Date(Date.now() + 24 * 60 * 60_000);

describe('feature gate', () => {
  it('blocks the API at once when a feature is switched off, and only for that firm', async () => {
    const { browser } = await signUp();
    const other = (await signUp()).browser;
    const firmId = await firmIdOf(browser);
    expect(await use(browser, 'CASES')).toBe('ok');
    await override(firmId, 'CASES', { enabled: false });
    expect(await use(browser, 'CASES')).toBe('FEATURE_LOCKED');
    expect(await use(other, 'CASES')).toBe('ok');
    await admin.send('delete', `/admin/firms/${firmId}/features/CASES`);
    expect(await use(browser, 'CASES')).toBe('ok');
  });

  it('opens an extra feature for one firm until the override expires', async () => {
    const { browser } = await signUp();
    const firmId = await firmIdOf(browser);
    expect(await use(browser, 'AI_DOCUMENT_QA')).toBe('FEATURE_LOCKED');
    await override(firmId, 'AI_DOCUMENT_QA', { enabled: true, expiresOn: '2099-01-01' });
    expect(await use(browser, 'AI_DOCUMENT_QA')).toBe('ok');
    await ownerDb.firmFeatureOverride.updateMany({ where: { firmId }, data: { expiresAt: YESTERDAY } });
    expect(await use(browser, 'AI_DOCUMENT_QA')).toBe('FEATURE_LOCKED');
  });

  it('lets the global switch win over an override', async () => {
    const { browser } = await signUp();
    await override(await firmIdOf(browser), 'AI_DOCUMENT_QA', { enabled: true });
    await admin.send('patch', '/admin/features/AI_DOCUMENT_QA', { isActive: false });
    expect(await use(browser, 'AI_DOCUMENT_QA')).toBe('FEATURE_LOCKED');
    await admin.send('patch', '/admin/features/AI_DOCUMENT_QA', { isActive: true });
    expect(await use(browser, 'AI_DOCUMENT_QA')).toBe('ok');
  });

  it('allows everything in the grace period, then reading only', async () => {
    const { browser } = await signUp();
    const firmId = await firmIdOf(browser);
    await endSubscription(firmId, YESTERDAY, TOMORROW);
    expect(await use(browser, 'CASES', 'post')).toBe('ok');
    await endSubscription(firmId, YESTERDAY, YESTERDAY);
    expect(await use(browser, 'CASES')).toBe('ok');
    expect(await use(browser, 'CASES', 'post')).toBe('SUBSCRIPTION_EXPIRED');
    expect((await browser.send('get', '/auth/me')).body.data.subscription.status).toBe('EXPIRED');
  });
});

describe('team limit', () => {
  const invite = (browser: Browser) => browser.send('post', '/invitations', { phone: newPhone(), role: 'JUNIOR' });

  it('counts members and waiting invitations, also when sent at the same moment', async () => {
    const { browser } = await signUp();
    const results = await Promise.all(Array.from({ length: 6 }, () => invite(browser)));
    const codes = results.map((res) => (res.status === 201 ? 'sent' : res.body.error.code)).sort();
    expect(codes).toEqual([...Array(4).fill('LIMIT_REACHED'), 'sent', 'sent']);
  });

  it('allows sending an invitation again to the same number when the team is full', async () => {
    const { browser } = await signUp();
    await invite(browser);
    const phone = newPhone();
    const send = () => browser.send('post', '/invitations', { phone, role: 'CLERK' });
    expect((await send()).status).toBe(201);
    expect((await send()).status).toBe(201);
  });

  it('is checked again when someone accepts or is enabled', async () => {
    const { browser } = await signUp();
    const firmId = await firmIdOf(browser);
    const clerk = await addMember(browser, 'CLERK');
    await browser.send('patch', `/members/${clerk.memberId}`, { status: 'DISABLED' });
    const phone = newPhone();
    await browser.send('post', '/invitations', { phone, role: 'CLERK' });
    await override(firmId, 'TEAM_MEMBERS', { enabled: true, limit: 1 });

    const accept = await new Browser().send('post', '/invitations/accept', {
      token: lastInviteToken(phone), name: 'Late Person', password: PASSWORD,
    });
    expect(accept.body.error.code).toBe('LIMIT_REACHED');
    const enable = await browser.send('patch', `/members/${clerk.memberId}`, { status: 'ACTIVE' });
    expect(enable.body.error.code).toBe('LIMIT_REACHED');
  });

  it('still lets an owner remove access after the subscription ends', async () => {
    const { browser } = await signUp();
    const clerk = await addMember(browser, 'CLERK');
    await endSubscription(await firmIdOf(browser), YESTERDAY, YESTERDAY);
    expect((await invite(browser)).body.error.code).toBe('SUBSCRIPTION_EXPIRED');
    expect((await browser.send('patch', `/members/${clerk.memberId}`, { status: 'DISABLED' })).status).toBe(200);
  });
});

describe('monthly limit', () => {
  it('never passes the limit, even with parallel requests, and starts again next month', async () => {
    const { browser } = await signUp();
    const firmId = await firmIdOf(browser);
    await override(firmId, 'TEAM_MEMBERS', { enabled: true });
    await override(firmId, 'SMS', { enabled: true, limit: 2 });
    const invite = () => browser.send('post', '/invitations', { phone: newPhone(), role: 'JUNIOR' });
    const results = await Promise.all(Array.from({ length: 5 }, invite));
    expect(results.filter((res) => res.status === 201)).toHaveLength(2);
    expect(results.filter((res) => res.body.error?.code === 'QUOTA_REACHED')).toHaveLength(3);

    await ownerDb.usageCounter.updateMany({ where: { firmId }, data: { month: new Date('2020-01-01') } });
    expect((await invite()).status).toBe(201);
  });
});

it('counts a monthly feature exactly when many requests use it without any lock', async () => {
  const firmId = await firmIdOf((await signUp()).browser);
  const tries = await Promise.allSettled(
    Array.from({ length: 30 }, () => withFirm(firmId, (tx) => consumeMonthly(tx, firmId, 'AI_REQUESTS'))),
  );
  expect(tries.filter((result) => result.status === 'fulfilled')).toHaveLength(20);
  expect((await ownerDb.usageCounter.findFirstOrThrow({ where: { firmId } })).used).toBe(20);
});

it('keeps the subscription page for owners and accountants', async () => {
  const { browser } = await signUp();
  const accountant = await addMember(browser, 'ACCOUNTANT');
  const junior = await addMember(browser, 'JUNIOR');
  expect((await accountant.browser.send('get', '/subscription')).status).toBe(200);
  expect((await junior.browser.send('get', '/subscription')).status).toBe(403);
});
