import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Browser, signInAdmin, signUp } from '../helpers.js';

/** Whatever is not in this list must need a login. */
const PUBLIC = [
  'GET /health', 'GET /plans', 'POST /auth/signup/otp', 'POST /auth/signup', 'POST /auth/login', 'POST /auth/password/otp',
  'POST /auth/password/reset', 'POST /invitations/lookup', 'POST /invitations/accept', 'POST /admin/auth/code', 'POST /admin/auth/login',
];
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

const contract = readFileSync('docs/api-contract.md', 'utf8');
const routes = [...contract.matchAll(/`(GET|POST|PUT|PATCH|DELETE) (\/[^`?\s]*)/g)]
  .map(([, method, path]) => ({ name: `${method} ${path}`, method: method!.toLowerCase() as Method, path: path!.replace(/:\w+/g, '0198c0de-0000-7000-8000-000000000000') }))
  .filter(({ name }) => !PUBLIC.includes(name));

describe('every route in the contract', () => {
  it('is found here', () => expect(routes.length).toBeGreaterThan(80));

  it('is closed to visitors and to made-up cookies', async () => {
    const forger = new Browser();
    forger.cookie = 'lfos_session=made-up; lfos_admin=made-up';
    for (const { name, method, path } of routes) {
      expect((await new Browser().send(method, path)).status, name).toBe(401);
      expect((await forger.send(method, path)).status, name).toBe(401);
    }
  });

  it('keeps owners out of the admin area, and admins out of the firms', async () => {
    const { browser: owner } = await signUp();
    const { browser: admin } = await signInAdmin();
    for (const { name, method, path } of routes) {
      const wrong = path.startsWith('/admin') ? owner : admin;
      expect((await wrong.send(method, path)).status, name).toBe(401);
    }
  });
});
