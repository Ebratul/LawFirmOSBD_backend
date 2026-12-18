import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { db, withFirm, withPlatform } from '../../src/config/database.js';
import { FEATURE_KEYS } from '../../src/config/features.js';
import {
  addCase, ADMIN_PASSWORD, Browser, firmIdOf, lastCode, lastSms, newAdmin, newPhone, ownerDb, PASSWORD, signInAdmin, signUp,
} from '../helpers.js';

const uuid = randomUUID();
const plan = (name: string, change = {}) => ({
  name,
  monthlyPricePoisha: 150_000,
  isActive: true,
  features: [{ key: 'CASES' }, { key: 'TEAM_MEMBERS', limit: 4 }],
  ...change,
});

const routes = [
  ['get', '/admin/auth/me', undefined],
  ['post', '/admin/auth/logout', undefined],
  ['get', '/admin/overview', undefined],
  ['get', '/admin/firms', undefined],
  ['get', `/admin/firms/${uuid}`, undefined],
  ['patch', `/admin/firms/${uuid}`, { status: 'SUSPENDED', reason: 'test' }],
  ['put', `/admin/firms/${uuid}/subscription`, { planId: uuid, periodEnd: '2099-01-01', note: 'test' }],
  ['put', `/admin/firms/${uuid}/features/CASES`, { enabled: true, reason: 'test' }],
  ['delete', `/admin/firms/${uuid}/features/CASES`, undefined],
  ['get', '/admin/plans', undefined],
  ['post', '/admin/plans', plan('Nobody')],
  ['put', `/admin/plans/${uuid}`, plan('Nobody')],
  ['get', '/admin/features', undefined],
  ['patch', '/admin/features/CASES', { isActive: false }],
  ['get', '/admin/audit', undefined],
] as const;

let admin: Awaited<ReturnType<typeof signInAdmin>>;
beforeAll(async () => {
  admin = await signInAdmin();
});

describe('admin sign-in', () => {
  it('sends a code only after the right password, and needs both', async () => {
    const { phone } = await newAdmin();
    const visitor = new Browser();
    expect((await visitor.send('post', '/admin/auth/code', { phone, password: 'wrong' })).status).toBe(401);
    expect(lastSms(phone)).toBeUndefined();

    expect((await visitor.send('post', '/admin/auth/code', { phone, password: ADMIN_PASSWORD })).status).toBe(202);
    const code = lastCode(phone);
    const login = (password: string, value: string) =>
      visitor.send('post', '/admin/auth/login', { phone, password, code: value });
    expect((await login('wrong', code)).body.error.code).toBe('INVALID_CREDENTIALS');
    expect((await login(ADMIN_PASSWORD, code === '000000' ? '111111' : '000000')).body.error.code).toBe('INVALID_OTP');
    expect((await login(ADMIN_PASSWORD, code)).status).toBe(200);
  });

  it('does not accept a firm user, and a firm login does not accept an admin', async () => {
    const { phone } = await signUp();
    const asAdmin = await new Browser().send('post', '/admin/auth/code', { phone, password: PASSWORD });
    const asUser = await new Browser().send('post', '/auth/login', { phone: admin.phone, password: ADMIN_PASSWORD });
    expect(asAdmin.status).toBe(401);
    expect(asUser.status).toBe(401);
  });

  it('ends at logout, and at once when the admin is deactivated', async () => {
    const first = await signInAdmin();
    const { cookie } = first.browser;
    await first.browser.send('post', '/admin/auth/logout');
    first.browser.cookie = cookie;
    expect((await first.browser.send('get', '/admin/auth/me')).status).toBe(401);

    const second = await signInAdmin();
    await ownerDb.admin.update({ where: { id: second.id }, data: { isActive: false } });
    expect((await second.browser.send('get', '/admin/auth/me')).status).toBe(401);
  });
});

describe('who can use admin routes', () => {
  it('nobody without an admin session, not even a firm owner', async () => {
    const owner = await signUp();
    const renamed = new Browser();
    renamed.cookie = owner.browser.cookie!.replace('lfos_session', 'lfos_admin');
    for (const visitor of [new Browser(), owner.browser, renamed]) {
      for (const [method, path, body] of routes) {
        expect((await visitor.send(method, path, body)).status, `${method} ${path}`).toBe(401);
      }
    }
  });

  it('an admin session opens no firm route', async () => {
    const other = new Browser();
    other.cookie = admin.browser.cookie!.replace('lfos_admin', 'lfos_session');
    for (const visitor of [admin.browser, other]) {
      expect((await visitor.send('get', '/auth/me')).status).toBe(401);
      expect((await visitor.send('get', '/members')).status).toBe(401);
    }
  });
});

describe('database barriers', () => {
  it('lets the API neither create nor change an admin', async () => {
    const create = db.admin.create({ data: { name: 'Intruder', phone: newPhone(), passwordHash: 'x' } });
    await expect(create).rejects.toThrow(/permission denied/);
    await expect(db.admin.updateMany({ data: { passwordHash: 'x' } })).rejects.toThrow(/permission denied/);
  });

  it('hides tables that were not opened to the Super Admin', async () => {
    const owner = await signUp();
    await owner.browser.send('post', '/invitations', { phone: newPhone(), role: 'CLERK' });
    const { caseId } = await addCase(owner.browser);
    await owner.browser.send('post', `/cases/${caseId}/hearings`, { date: '2099-01-01', purpose: 'Order' });
    await owner.browser.send('post', '/tasks', { title: 'Private task' });
    await owner.browser.send('post', '/appointments', { title: 'Private', date: '2099-01-01', startTime: '10:00' });
    await owner.browser.send('post', '/fees', { caseId, title: 'Private', amountPoisha: 500, agreedOn: '2026-01-01' });
    const paid = { requestId: randomUUID(), caseId, amountPoisha: 500, paidOn: '2026-01-01', method: 'CASH' };
    expect((await owner.browser.send('post', '/fee-payments', paid)).status).toBe(201);
    const seen = await withPlatform(async (tx) => ({
      firms: await tx.firm.count(),
      invitations: await tx.invitation.count(),
      activity: await tx.activityLog.count(),
      clients: await tx.client.count(),
      cases: await tx.legalCase.count(),
      hearings: await tx.hearing.count(),
      tasks: await tx.task.count(),
      appointments: await tx.appointment.count(),
      documents: await tx.document.count(),
      fees: await tx.fee.count(),
      payments: await tx.feePayment.count(),
    }));
    expect(seen.firms).toBeGreaterThan(0);
    expect(seen).toMatchObject({ invitations: 0, activity: 0, clients: 0, cases: 0, hearings: 0, tasks: 0, appointments: 0, documents: 0, fees: 0, payments: 0 });
  });

  it('does not let a firm change its own subscription or overrides', async () => {
    const firmId = await firmIdOf((await signUp()).browser);
    const extend = await withFirm(firmId, (tx) =>
      tx.subscription.updateMany({ where: { firmId }, data: { graceEndsAt: new Date('2099-01-01') } }),
    );
    expect(extend.count).toBe(0);
    const grant = withFirm(firmId, (tx) =>
      tx.firmFeatureOverride.create({
        data: { firmId, featureKey: 'SMS', enabled: true, reason: 'free', setById: admin.id },
      }),
    );
    await expect(grant).rejects.toThrow(/row-level security/);
  });

  it('does not allow the audit log to be changed or deleted', async () => {
    await expect(db.adminAuditLog.updateMany({ data: { action: 'x' } })).rejects.toThrow(/permission denied/);
    await expect(db.adminAuditLog.deleteMany()).rejects.toThrow(/permission denied/);
  });
});

describe('firms', () => {
  it('finds a firm by name, owner or phone, and filters by status', async () => {
    const name = `Searchable ${uuid.slice(0, 8)}`;
    const { phone } = await signUp(name);
    const find = async (query: string) =>
      (await admin.browser.send('get', `/admin/firms?${query}`)).body.data.map((firm: { name: string }) => firm.name);
    expect(await find(`search=${encodeURIComponent(name.toUpperCase())}`)).toEqual([name]);
    expect(await find(`search=${phone.slice(3)}`)).toEqual([name]);
    expect(await find(`search=${encodeURIComponent(name)}&status=TRIAL`)).toEqual([name]);
    expect(await find(`search=${encodeURIComponent(name)}&status=EXPIRED`)).toEqual([]);
  });

  it('suspends a firm at once and can bring it back', async () => {
    const { browser } = await signUp();
    const firmId = await firmIdOf(browser);
    const set = (status: string) => admin.browser.send('patch', `/admin/firms/${firmId}`, { status, reason: 'Unpaid bill' });
    await set('SUSPENDED');
    expect((await browser.send('get', '/auth/me')).status).toBe(401);
    await set('ACTIVE');
    expect((await browser.send('get', '/auth/me')).status).toBe(200);

    const audit = (await admin.browser.send('get', `/admin/audit?firmId=${firmId}`)).body.data;
    expect(audit.map((entry: { action: string }) => entry.action)).toEqual(['firm.activated', 'firm.suspended']);
    expect(audit[1]).toMatchObject({ metadata: { reason: 'Unpaid bill' }, admin: { name: 'Staff' } });
  });

  it('returns 404 for an unknown firm', async () => {
    for (const [method, path, body] of routes.filter(([, path]) => path.includes(`/firms/${uuid}`))) {
      expect((await admin.browser.send(method, path, body)).status, `${method} ${path}`).toBe(404);
    }
  });
});

describe('plans and subscriptions', () => {
  it('creates a plan, gives it to a firm and shows it to the firm', async () => {
    const name = `Plan ${randomUUID().slice(0, 8)}`;
    const created = await admin.browser.send('post', '/admin/plans', plan(name));
    expect(created.status).toBe(201);
    const { browser } = await signUp();
    const firmId = await firmIdOf(browser);
    const set = await admin.browser.send('put', `/admin/firms/${firmId}/subscription`, {
      planId: created.body.data.id,
      periodEnd: '2099-01-31',
      note: 'bKash 8N7A6B5C',
    });
    expect(set.status).toBe(204);

    const { data } = (await browser.send('get', '/subscription')).body;
    expect(data).toMatchObject({
      status: 'ACTIVE',
      plan: { name, monthlyPricePoisha: 150_000 },
      periodEnd: '2099-01-31T17:59:59.999Z',
      graceEndsAt: '2099-02-07T17:59:59.999Z',
    });
    const team = data.features.find((feature: { key: string }) => feature.key === 'TEAM_MEMBERS');
    expect(team).toMatchObject({ enabled: true, limit: 4, used: 1, source: 'PLAN' });
    expect((await browser.send('get', '/auth/me')).body.data.features).toEqual(['CASES', 'TEAM_MEMBERS']);
  });

  it('changes every firm on a plan when the plan changes', async () => {
    const name = `Plan ${randomUUID().slice(0, 8)}`;
    const planId = (await admin.browser.send('post', '/admin/plans', plan(name))).body.data.id;
    const { browser } = await signUp();
    await admin.browser.send('put', `/admin/firms/${await firmIdOf(browser)}/subscription`, {
      planId, periodEnd: '2099-01-31', note: 'cash',
    });
    await admin.browser.send('put', `/admin/plans/${planId}`, plan(name, { features: [{ key: 'TASKS' }] }));
    expect((await browser.send('get', '/auth/me')).body.data.features).toEqual(['TASKS']);
  });

  it('refuses a past date, an inactive plan and a used name', async () => {
    const name = `Plan ${randomUUID().slice(0, 8)}`;
    const planId = (await admin.browser.send('post', '/admin/plans', plan(name, { isActive: false }))).body.data.id;
    const firmId = await firmIdOf((await signUp()).browser);
    const set = (body: object) =>
      admin.browser.send('put', `/admin/firms/${firmId}/subscription`, { planId, periodEnd: '2099-01-31', note: 'cash', ...body });
    expect((await set({})).body.error.code).toBe('PLAN_NOT_AVAILABLE');
    await admin.browser.send('put', `/admin/plans/${planId}`, plan(name));
    expect((await set({ periodEnd: '2020-01-31' })).body.error.details[0].path).toBe('body.periodEnd');
    expect((await admin.browser.send('post', '/admin/plans', plan(name))).body.error.code).toBe('PLAN_NAME_TAKEN');
  });

  it('keeps the trial plan active, because sign-up needs it', async () => {
    const plans = (await admin.browser.send('get', '/admin/plans')).body.data;
    const trial = plans.find((item: { isTrial: boolean }) => item.isTrial);
    const res = await admin.browser.send('put', `/admin/plans/${trial.id}`, plan(trial.name, { isActive: false }));
    expect(res.body.error.code).toBe('TRIAL_PLAN_REQUIRED');
  });
});

it('keeps the feature list in the code and the database the same', async () => {
  const keys = (await admin.browser.send('get', '/admin/features')).body.data.map((feature: { key: string }) => feature.key);
  expect(keys).toEqual([...FEATURE_KEYS]);
});

it('shows overview numbers that add up, even while firms are signing up', async () => {
  const signUps = Promise.all(Array.from({ length: 8 }, () => signUp()));
  for (let i = 0; i < 25; i += 1) {
    const { total, ...parts } = (await admin.browser.send('get', '/admin/overview')).body.data.firms;
    expect(Object.values<number>(parts).reduce((sum, count) => sum + count, 0)).toBe(total);
  }
  await signUps;
});
