import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { addMember, Browser, lastInviteToken, lastSms, newPhone, PASSWORD, signUp } from '../helpers.js';

describe('invitations', () => {
  it('lets an invited junior create an account and join with the given role', async () => {
    const owner = await signUp('Karim Chamber');
    const phone = newPhone();
    const created = await owner.browser.send('post', '/invitations', { phone, role: 'JUNIOR' });
    const token = lastInviteToken(phone);
    expect(created.status).toBe(201);
    expect(created.text).not.toContain(token);

    const junior = new Browser();
    const lookup = await junior.send('post', '/invitations/lookup', { token });
    expect(lookup.body.data).toEqual({
      firmName: 'Karim Chamber',
      role: 'JUNIOR',
      phone: `${phone.slice(3, 6)}*****${phone.slice(-3)}`,
      hasAccount: false,
    });
    await junior.send('post', '/invitations/accept', { token, name: 'Junior', password: PASSWORD });
    expect((await junior.send('get', '/auth/me')).body.data.role).toBe('JUNIOR');
  });

  it('works only once', async () => {
    const owner = await signUp();
    const { phone } = await addMember(owner.browser, 'CLERK');
    const res = await new Browser().send('post', '/invitations/accept', {
      token: lastInviteToken(phone),
      password: PASSWORD,
    });
    expect(res.body.error.code).toBe('INVITATION_INVALID');
  });

  it('asks for a name when the person has no account', async () => {
    const owner = await signUp();
    const phone = newPhone();
    await owner.browser.send('post', '/invitations', { phone, role: 'CLERK' });
    const res = await new Browser().send('post', '/invitations/accept', {
      token: lastInviteToken(phone),
      password: PASSWORD,
    });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('body.name');
  });

  it('needs the real password when the person already has an account, then allows switching firms', async () => {
    const own = await signUp('Own Chamber');
    const other = await signUp('Second Chamber');
    await other.browser.send('post', '/invitations', { phone: own.phone, role: 'LAWYER' });
    const token = lastInviteToken(own.phone);
    const visitor = new Browser();
    const wrong = await visitor.send('post', '/invitations/accept', { token, name: 'X Y', password: 'a guessed password' });
    expect(wrong.status).toBe(401);

    await visitor.send('post', '/invitations/accept', { token, password: PASSWORD });
    const me = (await visitor.send('get', '/auth/me')).body.data;
    expect(me).toMatchObject({ role: 'LAWYER', firm: { name: 'Second Chamber' } });
    expect(me.firms).toHaveLength(2);

    const ownFirm = me.firms.find((firm: { name: string }) => firm.name === 'Own Chamber');
    await visitor.send('post', '/auth/switch-firm', { firmId: ownFirm.id });
    expect((await visitor.send('get', '/auth/me')).body.data.role).toBe('OWNER');
  });

  it('stops working when cancelled or replaced by a newer one', async () => {
    const owner = await signUp();
    const phone = newPhone();
    const invite = () => owner.browser.send('post', '/invitations', { phone, role: 'CLERK' });
    const lookup = (token: string) => new Browser().send('post', '/invitations/lookup', { token });
    await invite();
    const first = lastInviteToken(phone);
    const second = await invite();
    expect((await lookup(first)).status).toBe(404);
    expect((await lookup(lastInviteToken(phone))).status).toBe(200);
    await owner.browser.send('delete', `/invitations/${second.body.data.id}`);
    expect((await lookup(lastInviteToken(phone))).status).toBe(404);
  });

  it('refuses someone who is already on the team', async () => {
    const owner = await signUp();
    const { phone } = await addMember(owner.browser, 'CLERK');
    const res = await owner.browser.send('post', '/invitations', { phone, role: 'LAWYER' });
    expect(res.body.error.code).toBe('ALREADY_MEMBER');
  });
});

describe('members', () => {
  it('signs a disabled member out at once', async () => {
    const owner = await signUp();
    const junior = await addMember(owner.browser, 'JUNIOR');
    expect((await junior.browser.send('get', '/members')).status).toBe(200);
    await owner.browser.send('patch', `/members/${junior.memberId}`, { status: 'DISABLED' });
    expect((await junior.browser.send('get', '/members')).status).toBe(401);
    const login = await new Browser().send('post', '/auth/login', { phone: junior.phone, password: PASSWORD });
    expect(login.body.error.code).toBe('NO_ACTIVE_FIRM');
  });

  it('applies a role change to an open session', async () => {
    const owner = await signUp();
    const junior = await addMember(owner.browser, 'JUNIOR');
    expect((await junior.browser.send('get', '/activity')).status).toBe(403);
    await owner.browser.send('patch', `/members/${junior.memberId}`, { role: 'OWNER' });
    expect((await junior.browser.send('get', '/activity')).status).toBe(200);
  });

  it('never leaves a firm without an owner, even when two owners demote each other at once', async () => {
    // Several firms at once, so that the two requests really overlap.
    const statuses = await Promise.all(
      Array.from({ length: 12 }, async () => {
        const first = await signUp();
        const second = await addMember(first.browser, 'OWNER');
        const members = (await first.browser.send('get', '/members')).body.data;
        const firstId = members.find((member: { phone: string }) => member.phone === first.phone).id;
        const results = await Promise.all([
          first.browser.send('patch', `/members/${second.memberId}`, { role: 'CLERK' }),
          second.browser.send('patch', `/members/${firstId}`, { role: 'CLERK' }),
        ]);
        return results.map((res) => res.status).sort();
      }),
    );
    expect(statuses).toEqual(statuses.map(() => [200, 403]));
  });

  it('does not let an owner change themselves', async () => {
    const owner = await signUp();
    const [self] = (await owner.browser.send('get', '/members')).body.data;
    const res = await owner.browser.send('patch', `/members/${self.id}`, { role: 'CLERK' });
    expect(res.body.error.code).toBe('CANNOT_CHANGE_SELF');
  });

  it('lists a disabled member, and lets a new invitation bring them back', async () => {
    const owner = await signUp();
    const clerk = await addMember(owner.browser, 'CLERK');
    await owner.browser.send('patch', `/members/${clerk.memberId}`, { status: 'DISABLED' });
    await owner.browser.send('post', '/invitations', { phone: clerk.phone, role: 'ACCOUNTANT' });
    const back = new Browser();
    await back.send('post', '/invitations/accept', { token: lastInviteToken(clerk.phone), password: PASSWORD });
    expect((await back.send('get', '/auth/me')).body.data.role).toBe('ACCOUNTANT');
    expect((await owner.browser.send('get', '/members')).body.data).toHaveLength(2);
  });
});

describe('access rules', () => {
  const ownerOnly = [
    ['get', '/invitations', undefined],
    ['post', '/invitations', { phone: newPhone(), role: 'OWNER' }],
    ['delete', `/invitations/${randomUUID()}`, undefined],
    ['patch', `/members/${randomUUID()}`, { role: 'OWNER' }],
    ['patch', '/firm', { name: 'Taken over' }],
    ['get', '/activity', undefined],
  ] as const;

  it.each(['LAWYER', 'JUNIOR', 'CLERK', 'ACCOUNTANT'] as const)('%s cannot use owner actions', async (role) => {
    const owner = await signUp();
    const { browser } = await addMember(owner.browser, role);
    for (const [method, path, body] of ownerOnly) {
      expect((await browser.send(method, path, body)).status, `${method} ${path}`).toBe(403);
    }
  });

  it('requires sign-in on every private route', async () => {
    const visitor = new Browser();
    const routes = [...ownerOnly, ['get', '/members', undefined], ['get', '/auth/me', undefined], ['patch', '/users/me', { name: 'Anyone' }]] as const;
    for (const [method, path, body] of routes) {
      expect((await visitor.send(method, path, body)).status, `${method} ${path}`).toBe(401);
    }
  });

  it('rejects extra fields that try to raise privileges', async () => {
    const owner = await signUp();
    const { browser } = await addMember(owner.browser, 'JUNIOR');
    const res = await browser.send('patch', '/users/me', { name: 'Junior', role: 'OWNER' });
    expect(res.status).toBe(400);
  });
});

describe('activity log', () => {
  it('records firm changes, newest first, with paging', async () => {
    const owner = await signUp('Old Name');
    await owner.browser.send('patch', '/firm', { name: 'New Name' });
    const res = await owner.browser.send('get', '/activity?limit=1');
    expect(res.body.meta).toEqual({ page: 1, limit: 1, total: 2 });
    expect(res.body.data[0]).toMatchObject({
      action: 'firm.renamed',
      metadata: { from: 'Old Name', to: 'New Name' },
      actor: { name: 'Firm Owner' },
    });
  });
});

it('sends the invitation link in the SMS', async () => {
  const owner = await signUp('Link Chamber');
  const phone = newPhone();
  await owner.browser.send('post', '/invitations', { phone, role: 'CLERK' });
  expect(lastSms(phone)).toMatch(/^Link Chamber .*http:\/\/localhost:3000\/invite\/[\w-]{43}$/);
});
