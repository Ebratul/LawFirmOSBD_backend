import { randomInt } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import { PrismaPg } from '@prisma/adapter-pg';
import type { Express } from 'express';
import request from 'supertest';
import { vi } from 'vitest';
import { createApp } from '../src/app.js';
import { PrismaClient, type MemberRole } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/utils/crypto.js';
import { sms } from '../src/utils/sms.js';
import { OWNER_URL } from './global-setup.js';

/**
 * One server for a whole test file. Without it, supertest opens a port for every request. That uses up the ports
 * of the computer, and a request can then reach the server of another test file.
 */
export async function serve(application: Express): Promise<Server> {
  const server = application.listen(0);
  await once(server, 'listening');
  server.unref();
  return server;
}

export const app = await serve(createApp({ rateLimits: false }));
export const sent = vi.spyOn(sms, 'send').mockResolvedValue();

export const PASSWORD = 'correct horse battery';

/** A fresh number each time, so test files can share one database. */
export const newPhone = (): string => `+88017${randomInt(0, 100_000_000).toString().padStart(8, '0')}`;

export const lastSms = (phone: string): string | undefined =>
  sent.mock.calls.filter(([to]) => to === phone).at(-1)?.[1];

export const lastCode = (phone: string): string => /\d{6}/.exec(lastSms(phone) ?? '')?.[0] ?? '';
export const lastInviteToken = (phone: string): string =>
  /invite\/([\w-]+)/.exec(lastSms(phone) ?? '')?.[1] ?? '';

const ORIGIN = 'http://localhost:3000';

export class Browser {
  cookie: string | undefined;
  /** Makes it a known device. It stays after signing out, as in a real browser. */
  device: string | undefined;

  async send(method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) {
    const req = request(app)[method](`/api/v1${path}`).set('Origin', ORIGIN);
    const cookies = [this.cookie, this.device].filter(Boolean).join('; ');
    if (cookies) req.set('Cookie', cookies);
    const res = await (body ? req.send(body) : req);
    for (const set of (res.headers['set-cookie'] ?? []) as string[]) {
      const cookie = set.split(';')[0]!;
      if (cookie.startsWith('lfos_device_')) this.device = cookie;
      else this.cookie = cookie;
    }
    return res;
  }
}

export async function signUp(firmName = 'Test Chamber', phone = newPhone()) {
  const browser = new Browser();
  await browser.send('post', '/auth/signup/otp', { phone });
  const res = await browser.send('post', '/auth/signup', {
    phone,
    code: lastCode(phone),
    name: 'Firm Owner',
    firmName,
    password: PASSWORD,
  });
  if (res.status !== 201) throw new Error(`Sign-up failed: ${res.text}`);
  return { browser, phone };
}

export async function addMember(owner: Browser, role: MemberRole, phone = newPhone()) {
  await owner.send('post', '/invitations', { phone, role });
  const browser = new Browser();
  const res = await browser.send('post', '/invitations/accept', {
    token: lastInviteToken(phone),
    name: `Member ${role}`,
    password: PASSWORD,
  });
  if (res.status !== 200) throw new Error(`Invitation failed: ${res.text}`);
  const members = (await owner.send('get', '/members')).body.data as { id: string; phone: string }[];
  return { browser, phone, memberId: members.find((member) => member.phone === phone)!.id };
}

/** Connects as the table owner, which Row-Level Security does not limit. For preparing and checking data only. */
export const ownerDb = new PrismaClient({ adapter: new PrismaPg({ connectionString: OWNER_URL }) });

export const ADMIN_PASSWORD = 'a long password for our staff';

export async function newAdmin() {
  const phone = newPhone();
  const { id } = await ownerDb.admin.create({
    data: { name: 'Staff', phone, passwordHash: await hashPassword(ADMIN_PASSWORD) },
  });
  return { id, phone };
}

export async function signInAdmin() {
  const { id, phone } = await newAdmin();
  const browser = new Browser();
  await browser.send('post', '/admin/auth/code', { phone, password: ADMIN_PASSWORD });
  const res = await browser.send('post', '/admin/auth/login', { phone, password: ADMIN_PASSWORD, code: lastCode(phone) });
  if (res.status !== 200) throw new Error(`Admin login failed: ${res.text}`);
  return { browser, id, phone };
}

export const firmIdOf = async (browser: Browser): Promise<string> =>
  (await browser.send('get', '/auth/me')).body.data.firm.id;

export const caseInput = (clientId: string, change = {}) => ({
  clientId,
  clientRole: 'PLAINTIFF',
  opposingParty: 'Opposing Party',
  category: 'CIVIL',
  courtLevel: 'JUDGE_COURT',
  district: 'DHAKA',
  ...change,
});

export async function addClient(browser: Browser, change = {}): Promise<string> {
  const res = await browser.send('post', '/clients', { type: 'INDIVIDUAL', name: 'Test Client', ...change });
  if (res.status !== 201) throw new Error(`Client failed: ${res.text}`);
  return res.body.data.id;
}

export async function addCase(browser: Browser, change = {}) {
  const clientId = await addClient(browser);
  const res = await browser.send('post', '/cases', caseInput(clientId, change));
  if (res.status !== 201) throw new Error(`Case failed: ${res.text}`);
  return { clientId, caseId: res.body.data.id as string };
}
