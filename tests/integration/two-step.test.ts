import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/config/database.js';
import { cleanUp } from '../../src/modules/auth/cleanup.job.js';
import { addMember, Browser, lastCode, lastSms, newAdmin, newPhone, ADMIN_PASSWORD, ownerDb, PASSWORD, sent, firmIdOf, serve, signUp } from '../helpers.js';

const login = (browser: Browser, phone: string, more: object = {}) =>
  browser.send('post', '/auth/login', { phone, password: PASSWORD, ...more });
const smsCount = (phone: string) => sent.mock.calls.filter(([to]) => to === phone).length;
const isIn = async (browser: Browser) => (await browser.send('get', '/auth/me')).status === 200;
const wrongCode = (phone: string) => (lastCode(phone) === '111111' ? '222222' : '111111');
const ageCodes = (phone: string, minutes: number) =>
  db.otpCode.updateMany({ where: { phone }, data: { createdAt: new Date(Date.now() - minutes * 60_000) } });

/** Signs in on a new device, with the code. */
async function newDevice(phone: string): Promise<Browser> {
  const browser = new Browser();
  await login(browser, phone);
  const res = await login(browser, phone, { code: lastCode(phone) });
  if (res.status !== 200) throw new Error(res.text);
  await ageCodes(phone, 2);
  return browser;
}

describe('two-step login', () => {
  it('asks an owner for a code on a new device, and only once there', async () => {
    const { phone } = await signUp();
    const browser = new Browser();
    const first = await login(browser, phone);
    expect(first.status).toBe(202);
    expect(first.body.data).toEqual({ signedIn: false, resendAfterSeconds: 60 });
    expect(browser.cookie).toBeUndefined();
    expect(await isIn(browser)).toBe(false);
    expect((await login(browser, phone, { code: wrongCode(phone) })).body.error.code).toBe('INVALID_OTP');
    const code = lastCode(phone);
    expect((await login(browser, phone, { code })).status).toBe(200);
    expect(await isIn(browser)).toBe(true);

    await browser.send('post', '/auth/logout');
    expect((await login(browser, phone)).status).toBe(200);
    expect((await login(new Browser(), phone, { code })).body.error.code).toBe('INVALID_OTP');
  });

  it('does not accept the code without the password, and sends none for a wrong one', async () => {
    const { phone } = await signUp();
    const before = smsCount(phone);
    expect((await login(new Browser(), phone, { password: 'wrong' })).status).toBe(401);
    expect(smsCount(phone)).toBe(before);
    await login(new Browser(), phone);
    expect((await login(new Browser(), phone, { password: 'wrong', code: lastCode(phone) })).status).toBe(401);
  });

  it('does not accept a code that was made for something else', async () => {
    const { phone } = await signUp();
    await ageCodes(phone, 2);
    await new Browser().send('post', '/auth/password/otp', { phone });
    const resetCode = lastCode(phone);
    await login(new Browser(), phone);
    if (resetCode === lastCode(phone)) return;
    expect((await login(new Browser(), phone, { code: resetCode })).body.error.code).toBe('INVALID_OTP');
  });

  it('stops guessing after 5 tries', async () => {
    const { phone } = await signUp();
    const browser = new Browser();
    await login(browser, phone);
    const guesses = await Promise.all(Array.from({ length: 8 }, () => login(browser, phone, { code: wrongCode(phone) })));
    expect(guesses.every((res) => res.status === 400)).toBe(true);
    expect((await login(browser, phone, { code: lastCode(phone) })).body.error.code).toBe('INVALID_OTP');
  });

  it('sends one code when asked twice, and a new one after a minute', async () => {
    const { phone } = await signUp();
    const before = smsCount(phone);
    expect((await login(new Browser(), phone)).status).toBe(202);
    expect((await login(new Browser(), phone)).status).toBe(202);
    expect(smsCount(phone)).toBe(before + 1);
    await ageCodes(phone, 2);
    await login(new Browser(), phone);
    expect(smsCount(phone)).toBe(before + 2);
  });

  it('lets a person sign in on two new devices within a minute', async () => {
    const { phone } = await signUp();
    for (let i = 0; i < 2; i++) {
      const browser = new Browser();
      expect((await login(browser, phone)).status).toBe(202);
      expect((await login(browser, phone, { code: lastCode(phone) })).status).toBe(200);
    }
  });

  it('does not trust a device that another person made, copied or that has expired', async () => {
    const owner = await signUp();
    const other = await signUp();
    const thief = new Browser();
    thief.device = `${owner.browser.device!.split('=')[0]}=${other.browser.device!.split('=')[1]}`;
    expect((await login(thief, owner.phone)).status).toBe(202);
    await ownerDb.trustedDevice.updateMany({ where: { user: { phone: owner.phone } }, data: { expiresAt: new Date(Date.now() - 1) } });
    expect((await login(owner.browser, owner.phone)).status).toBe(202);
  });

  it('lets two people share one computer', async () => {
    const first = await signUp();
    const second = await signUp();
    expect(first.browser.device!.split('=')[0]).not.toBe(second.browser.device!.split('=')[0]);
  });

  it('is a choice for the others, protected by the password', async () => {
    const owner = await signUp();
    const { browser, phone } = await addMember(owner.browser, 'CLERK');
    const twoStep = async () => (await browser.send('get', '/auth/me')).body.data.twoStep;
    const set = (enabled: boolean, password = PASSWORD) => browser.send('put', '/auth/two-step', { enabled, password });
    expect(await twoStep()).toEqual({ enabled: false, required: false });
    expect((await login(new Browser(), phone)).status).toBe(200);

    expect((await set(true, 'wrong')).body.error.code).toBe('WRONG_PASSWORD');
    expect((await set(true)).status).toBe(204);
    expect(await twoStep()).toEqual({ enabled: true, required: false });
    expect((await login(new Browser(), phone)).status).toBe(202);
    expect((await set(false, 'wrong')).body.error.code).toBe('WRONG_PASSWORD');
    expect((await set(false)).status).toBe(204);
    expect((await login(new Browser(), phone)).status).toBe(200);
  });

  it('cannot be turned off by an owner, also when the person is an owner in another firm', async () => {
    const { browser, phone } = await signUp();
    expect((await browser.send('get', '/auth/me')).body.data.twoStep).toEqual({ enabled: true, required: true });
    expect((await browser.send('put', '/auth/two-step', { enabled: false, password: PASSWORD })).body.error.code).toBe('TWO_STEP_REQUIRED');

    const second = await signUp();
    await second.browser.send('post', '/invitations', { phone, role: 'CLERK' });
    const token = /invite\/([\w-]+)/.exec(lastSms(phone)!)![1];
    const clerk = new Browser();
    expect((await clerk.send('post', '/invitations/accept', { token, password: PASSWORD })).status).toBe(200);
    expect((await clerk.send('put', '/auth/two-step', { enabled: false, password: PASSWORD })).body.error.code).toBe('TWO_STEP_REQUIRED');
    expect((await login(new Browser(), phone)).status).toBe(202);
  });

  it('rejects bad input and visitors', async () => {
    const { browser, phone } = await signUp();
    for (const body of [{ enabled: 'yes', password: PASSWORD }, { enabled: true }, {}]) {
      expect((await browser.send('put', '/auth/two-step', body)).status).toBe(400);
    }
    expect((await login(new Browser(), phone, { code: '12' })).status).toBe(400);
    expect((await login(new Browser(), phone, { twoStep: false })).status).toBe(400);
    const visitor = new Browser();
    for (const [method, path] of [['put', '/auth/two-step'], ['get', '/auth/sessions'], ['post', '/auth/sessions/end-others'], ['delete', '/auth/sessions/0198c0de-0000-7000-8000-000000000000']] as const) {
      expect((await visitor.send(method, path)).status, path).toBe(401);
    }
  });
});

describe('devices', () => {
  const list = async (browser: Browser) =>
    (await browser.send('get', '/auth/sessions')).body.data as { id: string; current: boolean; userAgent: string | null }[];

  it('lists only the person\'s own and signs one out, which then needs a code again', async () => {
    const { browser, phone } = await signUp();
    const phoneBrowser = await newDevice(phone);
    const stranger = await signUp();
    const sessions = await list(browser);
    expect(sessions).toHaveLength(2);
    expect(sessions.filter(({ current }) => current)).toHaveLength(1);
    expect(Object.keys(sessions[0]!).sort()).toEqual(['createdAt', 'current', 'id', 'seenAt', 'userAgent']);

    const { id } = sessions.find(({ current }) => !current)!;
    expect((await stranger.browser.send('delete', `/auth/sessions/${id}`)).body.error.code).toBe('SESSION_NOT_FOUND');
    expect(await isIn(phoneBrowser)).toBe(true);
    expect((await browser.send('delete', '/auth/sessions/not-an-id')).status).toBe(400);
    expect((await browser.send('delete', `/auth/sessions/${id}`)).status).toBe(204);
    expect((await browser.send('delete', `/auth/sessions/${id}`)).status).toBe(404);
    expect(await isIn(phoneBrowser)).toBe(false);
    expect((await login(phoneBrowser, phone)).status).toBe(202);
    expect(await isIn(browser)).toBe(true);
  });

  it('signs out all the others and forgets them', async () => {
    const { browser, phone } = await signUp();
    const second = await newDevice(phone);
    const loggedOut = await newDevice(phone);
    await loggedOut.send('post', '/auth/logout');
    const stranger = await signUp();
    expect((await browser.send('post', '/auth/sessions/end-others')).status).toBe(204);
    expect(await list(browser)).toHaveLength(1);
    expect(await isIn(second)).toBe(false);
    expect(await isIn(stranger.browser)).toBe(true);
    expect((await login(loggedOut, phone)).status).toBe(202);
    expect((await login(browser, phone)).status).toBe(200);
    expect((await login(stranger.browser, stranger.phone)).status).toBe(200);
  });

  it('writes down when a device was last used', async () => {
    const { browser, phone } = await signUp();
    const hourAgo = new Date(Date.now() - 60 * 60_000);
    await db.session.updateMany({ where: { user: { phone } }, data: { seenAt: hourAgo } });
    await isIn(browser);
    const { seenAt } = await db.session.findFirstOrThrow({ where: { user: { phone } } });
    expect(Date.now() - seenAt.getTime()).toBeLessThan(60_000);
  });
});

describe('a stranger who knows only the phone number', () => {
  it('cannot use up the codes that the owner or the Super Admin needs to sign in', async () => {
    const { phone } = await signUp();
    const admin = await newAdmin();
    for (const number of [phone, admin.phone]) {
      for (let i = 0; i < 6; i++) {
        await new Browser().send('post', '/auth/password/otp', { phone: number });
        await db.otpCode.updateMany({ where: { phone: number, createdAt: { gt: new Date(Date.now() - 60_000) } }, data: { createdAt: new Date(Date.now() - 2 * 60_000) } });
      }
      expect((await new Browser().send('post', '/auth/password/otp', { phone: number })).status).toBe(429);
    }
    expect((await login(new Browser(), phone)).status).toBe(202);
    const code = await new Browser().send('post', '/admin/auth/code', { phone: admin.phone, password: ADMIN_PASSWORD });
    expect(code.status).toBe(202);
  });

  it('cannot keep the owner out of a known device with wrong passwords', async () => {
    const limited = await serve(createApp());
    const { phone, browser } = await signUp();
    const tryLogin = (password: string, cookie = '') =>
      request(limited).post('/api/v1/auth/login').set('Origin', 'http://localhost:3000').set('Cookie', cookie).send({ phone, password });
    for (let i = 0; i < 10; i++) await tryLogin('wrong');
    expect((await tryLogin(PASSWORD)).status).toBe(429);
    const madeUp = `${browser.device!.split('=')[0]}=made-up`;
    expect((await tryLogin(PASSWORD, madeUp)).status).toBe(429);
    expect((await tryLogin(PASSWORD, browser.device)).status).toBe(200);
    // A known device has a limit too.
    for (let i = 0; i < 10; i++) await tryLogin('wrong', browser.device);
    expect((await tryLogin(PASSWORD, browser.device)).status).toBe(429);
  });
});

describe('other findings of the review', () => {
  it.each([{ role: 'JUNIOR' }, { status: 'DISABLED' }])('cancels the open invitations of an owner who becomes %o', async (change) => {
    const owner = await signUp();
    const partner = await addMember(owner.browser, 'OWNER');
    // The trial has room for three people.
    await ownerDb.firmFeatureOverride.create({
      data: { firmId: await firmIdOf(owner.browser), featureKey: 'TEAM_MEMBERS', enabled: true, limit: 10, reason: 'Test', setById: (await newAdmin()).id },
    });
    const [backdoor, fromOwner] = [newPhone(), newPhone()];
    await partner.browser.send('post', '/invitations', { phone: backdoor, role: 'OWNER' });
    await owner.browser.send('post', '/invitations', { phone: fromOwner, role: 'CLERK' });
    expect((await owner.browser.send('patch', `/members/${partner.memberId}`, change)).status).toBe(200);
    const token = /invite\/([\w-]+)/.exec(lastSms(backdoor)!)![1];
    const res = await new Browser().send('post', '/invitations/accept', { token, name: 'Back Door', password: PASSWORD });
    expect(res.body.error.code).toBe('INVITATION_INVALID');
    const open = (await owner.browser.send('get', '/invitations')).body.data as { phone: string }[];
    expect(open.map(({ phone }) => phone)).toEqual([fromOwner]);
  });

  it('keeps web addresses out of the firm name, which goes into SMS', async () => {
    const { browser } = await signUp();
    const rename = async (name: string) => (await browser.send('patch', '/firm', { name })).status;
    for (const name of ['Win at prize.com', 'bKash www.evil', 'http://evil', 'পুরস্কার lnk.xyz/a', 'Two\nlines']) {
      expect(await rename(name), name).toBe(400);
    }
    for (const name of ['M.A. Rahman & Co.', 'মোঃ রহমান এন্ড কোং', 'Rahman/Karim Associates', 'Md.Karim Law Chamber', 'Adv. S.M.Islam']) {
      expect(await rename(name), name).toBe(200);
    }
  });

  it('removes old codes, sessions and devices, and keeps the rest', async () => {
    const old = await signUp();
    const current = await signUp();
    const longAgo = new Date(Date.now() - 40 * 24 * 60 * 60_000);
    const mine = { user: { phone: old.phone } };
    await db.otpCode.updateMany({ where: { phone: old.phone }, data: { createdAt: longAgo } });
    await db.session.updateMany({ where: mine, data: { expiresAt: longAgo } });
    await ownerDb.trustedDevice.updateMany({ where: mine, data: { expiresAt: longAgo } });
    await cleanUp();
    const count = async (phone: string) => [
      await db.otpCode.count({ where: { phone } }),
      await db.session.count({ where: { user: { phone } } }),
      await db.trustedDevice.count({ where: { user: { phone } } }),
    ];
    expect(await count(old.phone)).toEqual([0, 0, 0]);
    expect(await count(current.phone)).toEqual([1, 1, 1]);
  });
});
