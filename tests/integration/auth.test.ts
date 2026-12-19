import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { db } from '../../src/config/database.js';
import { app, Browser, lastCode, lastSms, newPhone, PASSWORD, serve, signUp } from '../helpers.js';

const signupBody = (phone: string, code: string) => ({
  phone,
  code,
  name: 'Adv. Rahman',
  firmName: 'Rahman Chamber',
  password: PASSWORD,
});

/** Moves earlier codes out of the 60-second resend window. */
const passResendWindow = (phone: string) =>
  db.otpCode.updateMany({ where: { phone }, data: { createdAt: new Date(Date.now() - 2 * 60_000) } });

describe('sign-up', () => {
  it('creates a firm with the person as owner and signs them in', async () => {
    const phone = newPhone();
    const browser = new Browser();
    await browser.send('post', '/auth/signup/otp', { phone });
    const res = await browser.send('post', '/auth/signup', signupBody(phone, lastCode(phone)));
    expect(res.status).toBe(201);
    expect(res.headers['set-cookie']?.[0]).toMatch(/HttpOnly.*SameSite=Lax/);

    const me = await browser.send('get', '/auth/me');
    expect(me.body.data).toMatchObject({
      user: { name: 'Adv. Rahman', phone },
      firm: { name: 'Rahman Chamber' },
      role: 'OWNER',
    });
    expect(me.text).not.toContain('passwordHash');
  });

  it('gives the same reply for an existing number, and sends it no code', async () => {
    const { phone } = await signUp();
    await passResendWindow(phone);
    const existing = await new Browser().send('post', '/auth/signup/otp', { phone });
    const fresh = await new Browser().send('post', '/auth/signup/otp', { phone: newPhone() });
    expect(existing.status).toBe(202);
    expect(existing.body).toEqual(fresh.body);
    expect(lastSms(phone)).not.toMatch(/\d{6}/);
  });

  it('rejects a wrong code, and locks the code after five tries', async () => {
    const phone = newPhone();
    const browser = new Browser();
    await browser.send('post', '/auth/signup/otp', { phone });
    const code = lastCode(phone);
    const wrong = code === '000000' ? '111111' : '000000';
    const tries = await Promise.all(
      Array.from({ length: 8 }, () => browser.send('post', '/auth/signup', signupBody(phone, wrong))),
    );
    expect(tries.every((res) => res.body.error.code === 'INVALID_OTP')).toBe(true);
    const res = await browser.send('post', '/auth/signup', signupBody(phone, code));
    expect(res.body.error.code).toBe('INVALID_OTP');
    expect((await db.otpCode.findFirstOrThrow({ where: { phone } })).attempts).toBe(5);
  });

  it('accepts a code only once, even when sent twice at the same moment', async () => {
    const phone = newPhone();
    await new Browser().send('post', '/auth/signup/otp', { phone });
    const body = signupBody(phone, lastCode(phone));
    const results = await Promise.all([1, 2].map(() => new Browser().send('post', '/auth/signup', body)));
    expect(results.map((res) => res.status).sort()).toEqual([201, 400]);
  });

  it('rejects an expired code', async () => {
    const phone = newPhone();
    await new Browser().send('post', '/auth/signup/otp', { phone });
    await db.otpCode.updateMany({ where: { phone }, data: { expiresAt: new Date(Date.now() - 1) } });
    const res = await new Browser().send('post', '/auth/signup', signupBody(phone, lastCode(phone)));
    expect(res.body.error.code).toBe('INVALID_OTP');
  });

  it('does not accept a sign-up code for a password reset', async () => {
    const phone = newPhone();
    await new Browser().send('post', '/auth/signup/otp', { phone });
    const res = await new Browser().send('post', '/auth/password/reset', {
      phone,
      code: lastCode(phone),
      password: PASSWORD,
    });
    expect(res.body.error.code).toBe('INVALID_OTP');
  });

  it('makes people wait a minute between codes and allows five an hour', async () => {
    const phone = newPhone();
    const ask = () => new Browser().send('post', '/auth/signup/otp', { phone });
    expect((await ask()).status).toBe(202);
    expect((await ask()).body.error.code).toBe('OTP_COOLDOWN');
    for (let i = 0; i < 4; i++) {
      await passResendWindow(phone);
      expect((await ask()).status).toBe(202);
    }
    await passResendWindow(phone);
    expect((await ask()).body.error.code).toBe('OTP_COOLDOWN');
  });

  it('stores neither the code nor the session token in readable form', async () => {
    const { phone, browser } = await signUp();
    const otp = await db.otpCode.findFirstOrThrow({ where: { phone } });
    const session = await db.session.findFirstOrThrow({ where: { user: { phone } } });
    expect(otp.codeHash).not.toContain(lastCode(phone));
    expect(session.tokenHash).not.toBe(browser.cookie!.split('=')[1]);
  });
});

describe('login and sessions', () => {
  it('accepts the right password, including a number typed in Bangla digits', async () => {
    const { phone, browser } = await signUp();
    const bangla = phone.slice(3).replace(/\d/g, (digit) => String.fromCharCode(0x09e6 + Number(digit)));
    const res = await browser.send('post', '/auth/login', { phone: bangla, password: PASSWORD });
    expect(res.status).toBe(200);
  });

  it('gives the same answer for a wrong password and an unknown number', async () => {
    const { phone } = await signUp();
    const wrong = await new Browser().send('post', '/auth/login', { phone, password: 'nope' });
    const unknown = await new Browser().send('post', '/auth/login', { phone: newPhone(), password: 'nope' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  it('makes the old cookie useless after logout', async () => {
    const { browser } = await signUp();
    const { cookie } = browser;
    expect((await browser.send('post', '/auth/logout')).status).toBe(204);
    browser.cookie = cookie;
    expect((await browser.send('get', '/auth/me')).status).toBe(401);
  });

  it('rejects an expired session', async () => {
    const { browser, phone } = await signUp();
    await db.session.updateMany({ where: { user: { phone } }, data: { expiresAt: new Date(Date.now() - 1) } });
    expect((await browser.send('get', '/auth/me')).status).toBe(401);
  });

  it('resets the password and signs out every device', async () => {
    const { browser, phone } = await signUp();
    await passResendWindow(phone);
    await new Browser().send('post', '/auth/password/otp', { phone });
    const password = 'another long password';
    const resetter = new Browser();
    const reset = await resetter.send('post', '/auth/password/reset', { phone, code: lastCode(phone), password });
    expect(reset.status).toBe(204);
    expect((await browser.send('get', '/auth/me')).status).toBe(401);
    const login = (from: Browser, value: string) => from.send('post', '/auth/login', { phone, password: value });
    expect((await login(resetter, PASSWORD)).status).toBe(401);
    // The reset proved who owns the phone, so this browser is known. The old one is not any more.
    expect((await login(resetter, password)).status).toBe(200);
    expect((await login(browser, password)).status).toBe(202);
  });

  it('sends no SMS when resetting an unknown number, and does not say so', async () => {
    const phone = newPhone();
    expect((await new Browser().send('post', '/auth/password/otp', { phone })).status).toBe(202);
    expect(lastSms(phone)).toBeUndefined();
  });
});

describe('request protection', () => {
  it('blocks a signed-in request from another site or with no origin', async () => {
    const { browser } = await signUp();
    const post = () => request(app).post('/api/v1/auth/logout').set('Cookie', browser.cookie!);
    expect((await post().set('Origin', 'https://evil.test')).body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    expect((await post()).body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    expect((await browser.send('get', '/auth/me')).status).toBe(200);
  });

  it('limits failed logins for one phone number', async () => {
    const limited = await serve(createApp());
    const login = (password: string, phone: string) =>
      request(limited).post('/api/v1/auth/login').send({ phone, password });
    const { phone } = await signUp();
    for (let i = 0; i < 10; i++) expect((await login('wrong', phone)).status).toBe(401);
    expect((await login(PASSWORD, phone)).status).toBe(429);
    expect((await login('wrong', newPhone())).status).toBe(401);
  });
});
