import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { withFirm, withPlatform } from '../../src/config/database.js';
import { todayInDhaka } from '../../src/utils/dhaka-time.js';
import { SmsRejected } from '../../src/utils/sms.js';
import { addCase, addClient, addMember, Browser, caseInput, firmIdOf, newPhone, ownerDb, sent, signInAdmin, signUp } from '../helpers.js';

const today = todayInDhaka();
const code = (res: { body: { error?: { code: string } } }) => res.body.error?.code;
const errorPath = (res: { body: { error?: { details?: { path: string }[] } } }) => res.body.error?.details?.[0]?.path;
const textsTo = (phone: string) => sent.mock.calls.filter(([to]) => to === phone).map(([, text]) => text);

let owner: Browser;
beforeAll(async () => {
  owner = (await signUp('রহমান চেম্বার')).browser;
});

const message = (change = {}) => ({ requestId: randomUUID(), text: 'কাগজ নিয়ে আসুন।', ...change });
const send = (browser: Browser, change: object) => browser.send('post', '/messages', message(change));
const note = (change = {}) => ({ kind: 'CALL', happenedOn: today, text: 'Will bring the deed', ...change });

async function clientWithCase(browser = owner) {
  const phone = newPhone();
  const clientId = await addClient(browser, { name: 'করিম', phone });
  const caseId = (await browser.send('post', '/cases', caseInput(clientId))).body.data.id as string;
  return { phone, clientId, caseId };
}

describe('sending an SMS by hand', () => {
  it('signs it with the chamber, writes it down and counts it', async () => {
    const { browser } = await signUp('রহমান চেম্বার');
    const { phone, clientId, caseId } = await clientWithCase(browser);
    const used = async () => (await browser.send('get', '/reminders/settings')).body.data.sms.used as number;
    const res = await send(browser, { caseId });
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ id: expect.any(String), status: 'SENT' });
    expect(textsTo(phone)).toEqual(['কাগজ নিয়ে আসুন।\n- রহমান চেম্বার'.normalize()]);
    expect(await used()).toBe(1);
    await send(browser, { clientId });
    for (const [query, total] of [['', 2], [`?clientId=${clientId}`, 2], [`?caseId=${caseId}`, 1]] as const) {
      expect((await browser.send('get', `/messages${query}`)).body.meta.total, query).toBe(total);
    }
    expect((await browser.send('get', `/messages?caseId=${caseId}`)).body.data[0]).toMatchObject({
      phone, status: 'SENT', hearingDate: null, client: { id: clientId }, case: { id: caseId }, sentBy: { name: 'Firm Owner' },
    });
    const log = (await browser.send('get', '/activity')).body.data[0];
    expect(log).toMatchObject({ action: 'sms.sent', entityType: 'client', entityId: clientId, metadata: {} });
  });

  it('sends once when the request arrives several times', async () => {
    const { phone, caseId, clientId } = await clientWithCase();
    const body = message({ caseId });
    const tries = await Promise.all([1, 2, 3, 4].map(() => owner.send('post', '/messages', body)));
    expect(tries.map((res) => res.status)).toEqual([201, 201, 201, 201]);
    expect(new Set(tries.map((res) => res.body.data.id)).size).toBe(1);
    expect(textsTo(phone)).toHaveLength(1);
    expect(code(await owner.send('post', '/messages', { ...body, text: 'Other' }))).toBe('MESSAGE_ALREADY_SENT');
    expect(code(await owner.send('post', '/messages', { ...body, caseId: null, clientId }))).toBe('MESSAGE_ALREADY_SENT');
    const withoutCase = message({ clientId });
    await owner.send('post', '/messages', withoutCase);
    const other = await clientWithCase();
    expect(code(await owner.send('post', '/messages', { ...withoutCase, clientId: other.clientId }))).toBe('MESSAGE_ALREADY_SENT');
    expect(textsTo(other.phone)).toHaveLength(0);
  });

  it('says so when it was refused, or when nobody knows', async () => {
    const { phone, clientId } = await clientWithCase();
    sent.mockRejectedValueOnce(new SmsRejected('bad number'));
    expect((await send(owner, { clientId })).body.data.status).toBe('FAILED');
    sent.mockRejectedValueOnce(new Error('timeout'));
    const body = message({ clientId });
    expect((await owner.send('post', '/messages', body)).body.data.status).toBe('UNKNOWN');
    expect((await owner.send('post', '/messages', body)).body.data.status).toBe('UNKNOWN');
    expect(textsTo(phone)).toHaveLength(2);
  });

  it('refuses a client without a phone or who said no, blanks that are not filled in, and bad input', async () => {
    const noPhone = await addClient(owner);
    const refused = await addClient(owner, { phone: newPhone(), smsAllowed: false });
    const { clientId, caseId } = await clientWithCase();
    expect(code(await send(owner, { clientId: noPhone }))).toBe('CLIENT_HAS_NO_PHONE');
    expect(code(await send(owner, { clientId: refused }))).toBe('SMS_NOT_ALLOWED');
    for (const text of ['তারিখ {তারিখ}', 'x {anything} y', ' ', 'a'.repeat(501)]) {
      expect(errorPath(await send(owner, { clientId, text })), text.slice(0, 20)).toBe('body.text');
    }
    expect(errorPath(await send(owner, { clientId, caseId }))).toBe('body.caseId');
    expect(errorPath(await send(owner, {}))).toBe('body.caseId');
    expect(errorPath(await send(owner, { clientId, requestId: 'x' }))).toBe('body.requestId');
    expect((await send(owner, { clientId: randomUUID() })).status).toBe(404);
  });

  it('fits the longest text with the longest chamber name', async () => {
    const { browser } = await signUp('ক'.repeat(120));
    const { clientId } = await clientWithCase(browser);
    expect((await send(browser, { clientId, text: 'ক'.repeat(500) })).body.data.status).toBe('SENT');
  });

  it('stops at the monthly limit and after the subscription', async () => {
    const { browser } = await signUp();
    const { phone, clientId } = await clientWithCase(browser);
    const firmId = await firmIdOf(browser);
    const admin = (await signInAdmin()).browser;
    await admin.send('put', `/admin/firms/${firmId}/features/SMS`, { enabled: true, limit: 2, reason: 'test' });
    const tries = await Promise.all([1, 2, 3, 4].map(() => send(browser, { clientId })));
    expect(tries.map((res) => res.status).sort()).toEqual([201, 201, 429, 429]);
    expect(textsTo(phone)).toHaveLength(2);
    await ownerDb.subscription.update({ where: { firmId }, data: { startsAt: new Date(0), periodEnd: new Date(1), graceEndsAt: new Date(2) } });
    expect(code(await send(browser, { clientId }))).toBe('SUBSCRIPTION_EXPIRED');
    expect(code(await browser.send('post', '/notes', note({ clientId })))).toBe('SUBSCRIPTION_EXPIRED');
    expect((await browser.send('get', '/messages')).body.meta.total).toBe(2);
  });
});

describe('templates', () => {
  it('adds, changes and removes them', async () => {
    const { browser } = await signUp();
    const add = (change = {}) => browser.send('post', '/sms-templates', { title: 'Papers', text: 'প্রিয় {নাম}, {মামলা} {তারিখ}', ...change });
    const { id } = (await add()).body.data;
    expect((await browser.send('get', '/sms-templates')).body.data).toEqual([{ id, title: 'Papers', text: 'প্রিয় {নাম}, {মামলা} {তারিখ}'.normalize() }]);
    expect(errorPath(await add({ text: 'Dear {nmae}' }))).toBe('body.text');
    expect(errorPath(await add({ title: ' ' }))).toBe('body.title');
    expect((await browser.send('put', `/sms-templates/${id}`, { title: 'New', text: 'Hello {name}' })).status).toBe(204);
    expect((await browser.send('post', `/sms-templates/${id}/remove`)).status).toBe(204);
    expect((await browser.send('post', `/sms-templates/${id}/remove`)).status).toBe(404);
    expect((await browser.send('put', `/sms-templates/${id}`, { title: 'New', text: 'Hello' })).status).toBe(404);
    expect((await browser.send('get', '/sms-templates')).body.data).toEqual([]);
  });

  it('keeps room for 50', async () => {
    const { browser } = await signUp();
    const firmId = await firmIdOf(browser);
    await ownerDb.smsTemplate.createMany({ data: Array.from({ length: 49 }, (_, i) => ({ firmId, title: `T${i}`, text: 'x' })) });
    const tries = await Promise.all([1, 2].map(() => browser.send('post', '/sms-templates', { title: 'Last', text: 'Hello' })));
    expect(tries.map((res) => res.status).sort()).toEqual([201, 409]);
  });
});

describe('notes of calls and meetings', () => {
  it('belong to the client, also when written on a case', async () => {
    const { clientId, caseId } = await clientWithCase();
    const add = async (change: object) => (await owner.send('post', '/notes', note(change))).body.data.id as string;
    const call = await add({ caseId, happenedOn: '2026-02-03' });
    const meeting = await add({ clientId, kind: 'MEETING', text: 'Wants to settle' });
    const ids = async (query: string) => (await owner.send('get', `/notes?${query}`)).body.data.map((item: { id: string }) => item.id);
    expect(await ids(`clientId=${clientId}`)).toEqual([meeting, call]);
    expect(await ids(`caseId=${caseId}`)).toEqual([call]);
    expect(await ids(`clientId=${clientId}&search=SETTLE`)).toEqual([meeting]);
    expect(await ids(`caseId=${caseId}&search=${encodeURIComponent('করিম')}`)).toEqual([call]);
    expect((await owner.send('get', `/notes?caseId=${caseId}`)).body.data[0]).toEqual({
      id: call, kind: 'CALL', happenedOn: '2026-02-03', text: 'Will bring the deed',
      client: { id: clientId, name: 'করিম' }, case: expect.objectContaining({ id: caseId }), author: { userId: expect.any(String), name: 'Firm Owner' },
    });
    const { action, entityId, metadata } = (await owner.send('get', '/activity')).body.data[0];
    expect({ action, entityId, metadata }).toEqual({ action: 'note.added', entityId: clientId, metadata: {} });
  });

  it('can be written after the case is closed and the client archived', async () => {
    const { clientId, caseId } = await clientWithCase();
    await owner.send('post', `/cases/${caseId}/close`, { outcome: 'WON', closedOn: today });
    await owner.send('post', `/clients/${clientId}/archive`);
    expect((await owner.send('post', '/notes', note({ caseId }))).status).toBe(201);
  });

  it('rejects bad input', async () => {
    const { clientId, caseId } = await clientWithCase();
    const path = async (change: object) => errorPath(await owner.send('post', '/notes', note({ clientId, ...change })));
    expect(await path({ caseId })).toBe('body.caseId');
    expect(await path({ clientId: null })).toBe('body.caseId');
    expect(await path({ happenedOn: '2099-01-01' })).toBe('body.happenedOn');
    expect(await path({ kind: 'EMAIL' })).toBe('body.kind');
    expect(await path({ text: ' ' })).toBe('body.text');
  });

  it('lets only the writer change a note, and the head of chamber remove it', async () => {
    const { browser } = await signUp();
    const clerk = (await addMember(browser, 'CLERK')).browser;
    const junior = (await addMember(browser, 'JUNIOR')).browser;
    const { clientId } = await clientWithCase(browser);
    const { id } = (await clerk.send('post', '/notes', note({ clientId }))).body.data;
    expect(code(await browser.send('put', `/notes/${id}`, note({ text: 'Changed' })))).toBe('NOT_YOUR_NOTE');
    expect(code(await junior.send('post', `/notes/${id}/remove`))).toBe('NOT_YOUR_NOTE');
    expect((await clerk.send('put', `/notes/${id}`, note({ text: 'Corrected' }))).status).toBe(204);
    expect((await junior.send('get', '/notes')).body.data).toMatchObject([{ id, text: 'Corrected' }]);
    expect((await browser.send('post', `/notes/${id}/remove`)).status).toBe(204);
    expect((await clerk.send('get', '/notes')).body).toMatchObject({ data: [], meta: { total: 0 } });
    expect((await clerk.send('put', `/notes/${id}`, note())).status).toBe(404);
    expect(await ownerDb.contactNote.count({ where: { id } })).toBe(1);
  });
});

describe('who can reach them', () => {
  it('follows the role', async () => {
    const { browser } = await signUp();
    const { clientId } = await clientWithCase(browser);
    const accountant = (await addMember(browser, 'ACCOUNTANT')).browser;
    const clerk = (await addMember(browser, 'CLERK')).browser;
    for (const path of ['/messages', '/sms-templates', '/notes']) expect((await accountant.send('get', path)).status, path).toBe(403);
    expect((await send(accountant, { clientId })).status).toBe(403);
    expect((await accountant.send('post', '/notes', note({ clientId }))).status).toBe(403);
    expect((await send(clerk, { clientId })).status).toBe(201);
    expect((await clerk.send('get', '/sms-templates')).status).toBe(200);
    expect((await clerk.send('post', '/sms-templates', { title: 'Mine', text: 'Hello' })).status).toBe(403);
  });

  it('closes with the feature', async () => {
    const { browser } = await signUp();
    const admin = (await signInAdmin()).browser;
    await admin.send('put', `/admin/firms/${await firmIdOf(browser)}/features/COMMUNICATION`, { enabled: false, reason: 'test' });
    for (const path of ['/messages', '/sms-templates', '/notes']) expect(code(await browser.send('get', path)), path).toBe('FEATURE_LOCKED');
  });

  it('keeps out another firm, visitors and the Super Admin', async () => {
    const { phone, clientId, caseId } = await clientWithCase();
    const noteId = (await owner.send('post', '/notes', note({ caseId }))).body.data.id;
    const templateId = (await owner.send('post', '/sms-templates', { title: 'Papers', text: 'Hello' })).body.data.id;
    await send(owner, { clientId });
    const other = (await signUp('Other Chamber')).browser;
    const calls: ['post' | 'put', string, object?][] = [
      ['post', '/messages', message({ clientId })],
      ['post', '/messages', message({ caseId })],
      ['post', '/notes', note({ clientId })],
      ['post', '/notes', note({ caseId })],
      ['put', `/notes/${noteId}`, note()],
      ['post', `/notes/${noteId}/remove`],
      ['put', `/sms-templates/${templateId}`, { title: 'Mine', text: 'Hello' }],
      ['post', `/sms-templates/${templateId}/remove`],
    ];
    for (const [method, path, body] of calls) {
      expect((await other.send(method, path, body)).status, `${method} ${path}`).toBe(404);
      expect((await new Browser().send(method, path, body)).status, `${method} ${path}`).toBe(401);
    }
    for (const path of ['/messages', `/messages?clientId=${clientId}`, '/notes', `/notes?caseId=${caseId}`, '/sms-templates']) {
      expect((await other.send('get', path)).body.data, path).toEqual([]);
      expect((await new Browser().send('get', path)).status, path).toBe(401);
    }
    expect(textsTo(phone)).toHaveLength(1);

    const firmId = await firmIdOf(owner);
    const otherId = await firmIdOf(other);
    const where = { firmId };
    for (const read of [withPlatform, <T>(run: Parameters<typeof withFirm<T>>[1]) => withFirm(otherId, run)]) {
      expect(await read((tx) => tx.contactNote.findMany({ where }))).toEqual([]);
      expect(await read((tx) => tx.smsTemplate.findMany({ where }))).toEqual([]);
      expect(await read((tx) => tx.smsMessage.findMany({ where }))).toEqual([]);
    }
    await expect(withFirm(firmId, (tx) => tx.contactNote.deleteMany({ where }))).rejects.toThrow(/permission denied/);
    await expect(withFirm(firmId, (tx) => tx.smsTemplate.deleteMany({ where }))).rejects.toThrow(/permission denied/);
    const otherCase = (await addCase(other)).caseId;
    const authorId = (await owner.send('get', '/auth/me')).body.data.user.id as string;
    const data = { firmId, clientId, caseId: otherCase, authorId, kind: 'CALL' as const, happenedOn: new Date(), text: 'x' };
    await expect(withFirm(firmId, (tx) => tx.contactNote.create({ data }))).rejects.toThrow(/foreign key/i);
    const orphan = { firmId, clientId, phone, text: 'x', parts: 1 };
    await expect(withFirm(firmId, (tx) => tx.smsMessage.create({ data: orphan }))).rejects.toThrow(/sms_messages_origin/);
  });
});
