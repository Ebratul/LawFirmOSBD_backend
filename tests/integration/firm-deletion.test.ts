import { beforeAll, describe, expect, it } from 'vitest';
import { db, withFirm } from '../../src/config/database.js';
import { deleteDueFirms } from '../../src/modules/firm/deletion.job.js';
import { storedSize } from '../../src/utils/storage.js';
import { fullChamber } from '../full-chamber.js';
import { addDocument, addMember, Browser, firmIdOf, lastInviteToken, lastSms, newPhone, ownerDb, PASSWORD, signInAdmin, signUp } from '../helpers.js';

const ask = (browser: Browser, firmName: string, password = PASSWORD) =>
  browser.send('post', '/firm/deletion', { firmName, password });
const me = async (browser: Browser) => (await browser.send('get', '/auth/me')).body.data;
const makeDue = (id: string, minutesAgo = 61) =>
  ownerDb.firm.update({ where: { id }, data: { deletionDueAt: new Date(Date.now() - minutesAgo * 60_000) } });
const exists = async (id: string) => (await ownerDb.firm.count({ where: { id } })) === 1;

/** Every table with a firm in it, read from the database itself, so that a new one cannot be forgotten. */
async function rowsOf(firmId: string): Promise<Record<string, number>> {
  const tables = await ownerDb.$queryRaw<{ name: string }[]>`
    SELECT table_name AS name FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name = 'firm_id' AND table_name <> 'firm_deletions' ORDER BY 1`;
  const counts: Record<string, number> = {};
  for (const { name } of tables) {
    const [row] = await ownerDb.$queryRawUnsafe<{ count: bigint }[]>(`SELECT count(*) FROM "${name}" WHERE firm_id = $1::uuid`, firmId);
    counts[name] = Number(row!.count);
  }
  return counts;
}

describe('asking to delete a chamber', () => {
  let owner: Browser;
  let phone: string;
  let lawyer: Browser;
  beforeAll(async () => {
    ({ browser: owner, phone } = await signUp('Closing Chamber'));
    lawyer = (await addMember(owner, 'LAWYER')).browser;
  });

  it('needs the owner, the password and the exact name', async () => {
    expect((await ask(lawyer, 'Closing Chamber')).status).toBe(403);
    expect((await lawyer.send('delete', '/firm/deletion')).status).toBe(403);
    expect((await ask(owner, 'Closing Chamber', 'wrong')).body.error.code).toBe('WRONG_PASSWORD');
    expect((await ask(owner, 'Closing')).body.error.code).toBe('WRONG_FIRM_NAME');
    expect((await owner.send('post', '/firm/deletion', {})).status).toBe(400);
    expect((await me(owner)).firm.deletionDueAt).toBeNull();
  });

  it('waits 14 days, tells every owner by SMS and everyone on the screen, and can be cancelled by any owner', async () => {
    const second = await addMember(owner, 'OWNER');
    const res = await ask(owner, ' Closing Chamber ');
    expect(res.status).toBe(200);
    const days = (Date.parse(res.body.data.deletionDueAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(13.9);
    expect(days).toBeLessThan(15);
    for (const to of [phone, second.phone]) expect(lastSms(to)).toContain('Closing Chamber-এর সব তথ্য');
    expect((await me(lawyer)).firm.deletionDueAt).toBe(res.body.data.deletionDueAt);
    expect((await ask(owner, 'Closing Chamber')).body.error.code).toBe('DELETION_PENDING');
    expect((await owner.send('post', '/clients', { type: 'INDIVIDUAL', name: 'Late Client' })).status).toBe(201);

    expect((await second.browser.send('delete', '/firm/deletion')).status).toBe(204);
    expect((await second.browser.send('delete', '/firm/deletion')).status).toBe(204);
    expect((await me(owner)).firm.deletionDueAt).toBeNull();
    const actions = (await owner.send('get', '/activity')).body.data.map((item: { action: string }) => item.action);
    expect(actions.filter((action: string) => action.startsWith('firm.deletion'))).toEqual(['firm.deletion_cancelled', 'firm.deletion_requested']);
  });

  it('does not touch another chamber', async () => {
    const { browser } = await signUp('Other Chamber');
    await ask(owner, 'Closing Chamber');
    await browser.send('delete', '/firm/deletion');
    expect((await me(owner)).firm.deletionDueAt).not.toBeNull();
    expect((await me(browser)).firm.deletionDueAt).toBeNull();
  });
});

describe('deleting it', () => {
  it('removes every row and file of that chamber, and nothing of others', async () => {
    const gone = await fullChamber('Gone Chamber');
    const kept = await fullChamber('Kept Chamber');
    // Somebody who works in both keeps the account.
    const both = newPhone();
    await addMember(gone.owner, 'LAWYER', both);
    await kept.owner.send('post', '/invitations', { phone: both, role: 'LAWYER' });
    expect((await new Browser().send('post', '/invitations/accept', { token: lastInviteToken(both), password: PASSWORD })).status).toBe(200);
    const before = await rowsOf(gone.firmId);
    expect(Object.entries(before).filter(([, count]) => count === 0)).toEqual([]);
    const keptBefore = await rowsOf(kept.firmId);

    expect((await ask(gone.owner, 'Gone Chamber')).status).toBe(200);
    await deleteDueFirms();
    expect(await rowsOf(gone.firmId)).toMatchObject({ clients: before.clients });

    await makeDue(gone.firmId);
    await deleteDueFirms();
    expect(await exists(gone.firmId)).toBe(false);
    expect(Object.values(await rowsOf(gone.firmId)).every((count) => count === 0)).toBe(true);
    for (const id of gone.files) expect(await storedSize(`firms/${gone.firmId}/${id}`)).toBeUndefined();
    expect(await ownerDb.user.count({ where: { phone: { in: [gone.phone, gone.clerk.phone] } } })).toBe(0);
    expect(await ownerDb.user.count({ where: { phone: both } })).toBe(1);
    expect(await ownerDb.firmDeletion.findUnique({ where: { firmId: gone.firmId } })).toMatchObject({ clients: 2, cases: 1, documents: 2 });
    expect(await ownerDb.adminAuditLog.count({ where: { metadata: { path: ['deletedFirmId'], equals: gone.firmId } } })).toBe(1);

    expect(await rowsOf(kept.firmId)).toEqual(keptBefore);
    for (const id of kept.files) expect(await storedSize(`firms/${kept.firmId}/${id}`)).toBeGreaterThan(0);
    expect((await gone.owner.send('get', '/auth/me')).status).toBe(401);
    const again = await signUp('Second Start', gone.phone);
    expect((await me(again.browser)).firm.name).toBe('Second Start');
  });

  it('closes the chamber at the due time, and waits an hour before removing it', async () => {
    const { browser, phone } = await signUp('Last Hour Chamber');
    const firmId = await firmIdOf(browser);
    const invited = newPhone();
    await browser.send('post', '/invitations', { phone: invited, role: 'CLERK' });
    await makeDue(firmId, 1);
    expect((await browser.send('get', '/clients')).status).toBe(401);
    expect((await browser.send('delete', '/firm/deletion')).status).toBe(401);
    expect((await new Browser().send('post', '/auth/login', { phone, password: PASSWORD })).body.error.code).toBe('NO_ACTIVE_FIRM');
    expect((await new Browser().send('post', '/invitations/lookup', { token: lastInviteToken(invited) })).status).toBe(404);
    await deleteDueFirms();
    expect(await exists(firmId)).toBe(true);
  });

  it('leaves a suspended chamber alone, and starts the waiting time again when it is opened', async () => {
    const { browser } = await signUp('Held Chamber');
    const firmId = await firmIdOf(browser);
    const document = await addDocument(browser);
    await ask(browser, 'Held Chamber');
    const { browser: admin } = await signInAdmin();
    await admin.send('patch', `/admin/firms/${firmId}`, { status: 'SUSPENDED', reason: 'court order' });
    await makeDue(firmId);
    await deleteDueFirms();
    expect(await exists(firmId)).toBe(true);
    expect(await storedSize(`firms/${firmId}/${document}`)).toBeGreaterThan(0);
    await admin.send('patch', `/admin/firms/${firmId}`, { status: 'ACTIVE', reason: 'order ended' });
    const { deletionDueAt } = (await admin.send('get', `/admin/firms/${firmId}`)).body.data;
    expect(Date.parse(deletionDueAt)).toBeGreaterThan(Date.now() + 13 * 86_400_000);
    expect((await browser.send('delete', '/firm/deletion')).status).toBe(204);
  });

  it('is refused by the database before the time, and for ordinary deleting', async () => {
    const { browser } = await signUp('Safe Chamber');
    const firmId = await firmIdOf(browser);
    await ask(browser, 'Safe Chamber');
    expect(await db.$queryRaw`SELECT app_delete_firm(${firmId}::uuid) AS deleted`).toEqual([{ deleted: false }]);
    for (const table of ['firms', 'clients', 'fee_payments', 'activity_logs', 'firm_deletions']) {
      await expect(withFirm(firmId, (tx) => tx.$executeRawUnsafe(`DELETE FROM ${table}`)), table).rejects.toThrow(/permission denied/);
    }
  });
});
