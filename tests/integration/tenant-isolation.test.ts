import { beforeAll, describe, expect, it } from 'vitest';
import { db, withFirm } from '../../src/config/database.js';
import { addMember, newPhone, signUp } from '../helpers.js';

let a: Awaited<ReturnType<typeof signUp>>;
let b: Awaited<ReturnType<typeof signUp>>;
let bMemberId: string;
let bInvitationId: string;
let aFirmId: string;
let bFirmId: string;

beforeAll(async () => {
  a = await signUp('Firm A');
  b = await signUp('Firm B');
  bMemberId = (await addMember(b.browser, 'JUNIOR')).memberId;
  const invitation = await b.browser.send('post', '/invitations', { phone: newPhone(), role: 'CLERK' });
  bInvitationId = invitation.body.data.id;
  aFirmId = (await a.browser.send('get', '/auth/me')).body.data.firm.id;
  bFirmId = (await b.browser.send('get', '/auth/me')).body.data.firm.id;
});

describe('firm A through the API', () => {
  it('sees only its own members, invitations and activity', async () => {
    const members = await a.browser.send('get', `/members?firmId=${bFirmId}`);
    expect(members.body.data.map((member: { phone: string }) => member.phone)).toEqual([a.phone]);
    expect((await a.browser.send('get', '/invitations')).body.data).toEqual([]);
    expect((await a.browser.send('get', '/activity')).body.meta.total).toBe(1);
  });

  it('gets 404 when changing records of firm B', async () => {
    expect((await a.browser.send('patch', `/members/${bMemberId}`, { role: 'OWNER' })).status).toBe(404);
    expect((await a.browser.send('delete', `/invitations/${bInvitationId}`)).status).toBe(404);
    expect((await a.browser.send('post', '/auth/switch-firm', { firmId: bFirmId })).status).toBe(404);
    expect((await b.browser.send('get', '/invitations')).body.data).toHaveLength(1);
  });

  it('cannot name another firm in the body', async () => {
    const res = await a.browser.send('patch', '/firm', { name: 'Hacked', firmId: bFirmId });
    expect(res.status).toBe(400);
  });
});

describe('database barrier, when code forgets the firm filter', () => {
  it('hides other firms inside withFirm', async () => {
    const firms = await withFirm(aFirmId, (tx) => tx.firm.findMany());
    expect(firms.map((firm) => firm.id)).toEqual([aFirmId]);
    expect(await withFirm(aFirmId, (tx) => tx.firmMember.count({ where: { firmId: bFirmId } }))).toBe(0);
  });

  it('blocks writes into another firm', async () => {
    const changed = await withFirm(aFirmId, (tx) =>
      tx.firmMember.updateMany({ where: { id: bMemberId }, data: { role: 'OWNER' } }),
    );
    expect(changed.count).toBe(0);
    const actor = await db.user.findUniqueOrThrow({ where: { phone: a.phone } });
    const insert = withFirm(aFirmId, (tx) =>
      tx.firmMember.create({ data: { firmId: bFirmId, userId: actor.id, role: 'OWNER' } }),
    );
    await expect(insert).rejects.toThrow(/row-level security/);
  });

  it('returns nothing without a firm, and the firm does not leak to the next query', async () => {
    await withFirm(aFirmId, (tx) => tx.firm.count());
    const counts = await Promise.all(Array.from({ length: 20 }, () => db.firmMember.count()));
    expect(new Set(counts)).toEqual(new Set([0]));
  });

  it('does not allow the activity log to be changed or deleted', async () => {
    const change = withFirm(aFirmId, (tx) => tx.activityLog.updateMany({ data: { action: 'x' } }));
    await expect(change).rejects.toThrow(/permission denied/);
    const remove = withFirm(aFirmId, (tx) => tx.activityLog.deleteMany());
    await expect(remove).rejects.toThrow(/permission denied/);
  });
});
