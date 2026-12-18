import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { withFirm } from '../../src/config/database.js';
import { fromDbDate, todayInDhaka } from '../../src/utils/dhaka-time.js';
import { addCase, addClient, addMember, Browser, caseInput, firmIdOf, newPhone, ownerDb, signInAdmin, signUp } from '../helpers.js';

const day = (offset: number) => fromDbDate(new Date(Date.parse(todayInDhaka()) + offset * 86_400_000));
const TODAY = day(0);

/** Most tests can share one firm. Each makes its own clients and cases. */
let owner: Browser;
beforeAll(async () => {
  owner = (await signUp('Case Chamber')).browser;
});

const code = (res: { body: { error?: { code: string } } }) => res.body.error?.code;
const errorPath = (res: { body: { error?: { details?: { path: string }[] } } }) => res.body.error?.details?.[0]?.path;
const getCase = async (caseId: string, browser = owner) => (await browser.send('get', `/cases/${caseId}`)).body.data;
const diary = async (caseId: string) => (await owner.send('get', `/cases/${caseId}/hearings`)).body.data;
const schedule = (caseId: string, date: string, purpose = 'Witness') =>
  owner.send('post', `/cases/${caseId}/hearings`, { date, purpose });
const record = (hearingId: string, change = {}) =>
  owner.send('post', `/hearings/${hearingId}/result`, { status: 'HELD', result: 'Order given', next: null, ...change });
const ids = (res: { body: { data: { id: string }[] } }) => res.body.data.map((item) => item.id);

describe('clients', () => {
  it('saves a client, with the phone in one format and empty fields as null', async () => {
    const id = await addClient(owner, { name: '  রহিম উদ্দিন ', phone: '০১৭১২-৩৪৫৬৭৮', address: '' });
    const { data } = (await owner.send('get', `/clients/${id}`)).body;
    expect(data).toMatchObject({ name: 'রহিম উদ্দিন', phone: '+8801712345678', address: null, archivedAt: null });
  });

  it('replaces every field when changed', async () => {
    const id = await addClient(owner, { name: 'Old Name', note: 'old' });
    expect((await owner.send('put', `/clients/${id}`, { type: 'ORGANIZATION', name: 'New Ltd' })).status).toBe(204);
    expect((await owner.send('get', `/clients/${id}`)).body.data).toMatchObject({ type: 'ORGANIZATION', name: 'New Ltd', note: null });
  });

  it('finds Bangla names however the letters were typed, and phones in Bangla digits', async () => {
    const phone = newPhone();
    // The same word twice: য় as one character, and as য followed by a dot.
    const id = await addClient(owner, { name: 'বিজ\u09DF কুমার', phone });
    const bangla = phone.slice(3).replace(/\d/g, (digit) => String.fromCharCode(0x09e6 + Number(digit)));
    for (const search of ['বিজ\u09AF\u09BC', 'বিজ\u09DF', bangla]) {
      expect(ids(await owner.send('get', `/clients?search=${encodeURIComponent(search)}`)), search).toEqual([id]);
    }
  });

  it('rejects bad input', async () => {
    const send = (body: object) => owner.send('post', '/clients', { type: 'INDIVIDUAL', name: 'Good Name', ...body });
    expect(errorPath(await send({ name: ' ' }))).toBe('body.name');
    expect(errorPath(await send({ phone: '123' }))).toBe('body.phone');
    expect((await send({ firmId: randomUUID() })).status).toBe(400);
  });

  it('archives a client only when no case is open, and can restore them', async () => {
    const { clientId, caseId } = await addCase(owner);
    const archive = () => owner.send('post', `/clients/${clientId}/archive`);
    expect(code(await archive())).toBe('CLIENT_HAS_OPEN_CASES');
    await owner.send('post', `/cases/${caseId}/close`, { outcome: 'WON', closedOn: TODAY });
    expect((await archive()).status).toBe(204);
    expect(ids(await owner.send('get', '/clients?archived=true'))).toContain(clientId);
    expect(ids(await owner.send('get', '/clients?limit=100'))).not.toContain(clientId);
    expect(code(await owner.send('post', '/cases', caseInput(clientId)))).toBe('CLIENT_ARCHIVED');
    await owner.send('post', `/clients/${clientId}/restore`);
    expect((await owner.send('post', '/cases', caseInput(clientId))).status).toBe(201);
  });
});

describe('cases', () => {
  it('saves the court details and shows them', async () => {
    const me = (await owner.send('get', '/auth/me')).body.data.user;
    const { caseId } = await addCase(owner, {
      caseType: 'দেওয়ানি মামলা', number: '১২৩', year: 2024, courtName: '২য় যুগ্ম জেলা জজ', lawSections: 'ধারা ৪২',
      filedOn: '2024-03-05', responsibleId: me.id,
    });
    expect(await getCase(caseId)).toMatchObject({
      number: '123', year: 2024, district: 'DHAKA', filedOn: '2024-03-05', status: 'OPEN', nextHearing: null,
      client: { name: 'Test Client' }, responsible: { userId: me.id, name: 'Firm Owner' },
    });
  });

  it('needs a district except in the Supreme Court, and a year with every number', async () => {
    const clientId = await addClient(owner);
    const send = (change: object) => owner.send('post', '/cases', caseInput(clientId, change));
    expect(errorPath(await send({ district: null }))).toBe('body.district');
    expect(errorPath(await send({ courtLevel: 'HIGH_COURT_DIVISION' }))).toBe('body.district');
    expect(errorPath(await send({ number: '12' }))).toBe('body.year');
    expect(errorPath(await send({ filedOn: day(1) }))).toBe('body.filedOn');
    expect((await send({ courtLevel: 'HIGH_COURT_DIVISION', district: null })).status).toBe(201);
  });

  it('finds a case by number, number with year, either party and phone', async () => {
    const phone = newPhone();
    const clientId = await addClient(owner, { name: `Plaintiff ${randomUUID()}`, phone });
    const opposingParty = `Opponent ${randomUUID()}`;
    const number = `N${randomUUID().slice(0, 8)}`;
    const id = (await owner.send('post', '/cases', caseInput(clientId, { number, year: 2023, opposingParty }))).body.data.id;
    const { name } = (await owner.send('get', `/clients/${clientId}`)).body.data;
    for (const search of [number, `${number}/2023`, `${number} / ২০২৩`, opposingParty, name, phone.slice(3)]) {
      expect(ids(await owner.send('get', `/cases?search=${encodeURIComponent(search)}`)), search).toEqual([id]);
    }
    expect(ids(await owner.send('get', `/cases?search=${number}/2022`))).toEqual([]);
  });

  it('filters by status, client, responsible person and missing next date', async () => {
    const { clientId, caseId } = await addCase(owner);
    const list = async (query: string) => ids(await owner.send('get', `/cases?clientId=${clientId}&${query}`));
    expect(await list('undated=true')).toEqual([caseId]);
    await schedule(caseId, day(3));
    expect(await list('undated=true')).toEqual([]);
    expect(await list('status=OPEN')).toEqual([caseId]);
    expect(await list('status=CLOSED')).toEqual([]);
    expect(await list(`responsibleId=${randomUUID()}`)).toEqual([]);
  });

  it('can be changed while open, also when the responsible person has left', async () => {
    const firm = (await signUp()).browser;
    const junior = await addMember(firm, 'JUNIOR');
    const { userId } = (await firm.send('get', '/members')).body.data.find((m: { id: string }) => m.id === junior.memberId);
    const { clientId, caseId } = await addCase(firm, { responsibleId: userId });
    await firm.send('patch', `/members/${junior.memberId}`, { status: 'DISABLED' });
    const change = (extra: object) => firm.send('put', `/cases/${caseId}`, caseInput(clientId, extra));
    expect((await change({ responsibleId: userId, note: 'Changed' })).status).toBe(204);
    expect((await change({})).status).toBe(204);
    expect(code(await change({ responsibleId: userId }))).toBe('MEMBER_NOT_FOUND');
  });

  it('closes with a result, cancels the next date, blocks changes, and opens again', async () => {
    const { clientId, caseId } = await addCase(owner);
    await schedule(caseId, day(5));
    const close = { outcome: 'SETTLED', closedOn: TODAY, closingNote: 'Agreed' };
    expect(errorPath(await owner.send('post', `/cases/${caseId}/close`, { ...close, closedOn: day(1) }))).toBe('body.closedOn');
    expect((await owner.send('post', `/cases/${caseId}/close`, close)).status).toBe(204);
    expect(await getCase(caseId)).toMatchObject({ status: 'CLOSED', outcome: 'SETTLED', closedOn: TODAY, nextHearing: null });
    const [entry] = await diary(caseId);
    expect(entry.status).toBe('CANCELLED');

    expect(code(await owner.send('post', `/cases/${caseId}/close`, close))).toBe('CASE_CLOSED');
    expect(code(await owner.send('put', `/cases/${caseId}`, caseInput(clientId)))).toBe('CASE_CLOSED');
    expect(code(await schedule(caseId, day(6)))).toBe('CASE_CLOSED');
    expect(code(await record(entry.id))).toBe('CASE_CLOSED');

    expect((await owner.send('post', `/cases/${caseId}/reopen`)).status).toBe(204);
    expect(await getCase(caseId)).toMatchObject({ status: 'OPEN', outcome: null, closedOn: null });
    expect(code(await owner.send('post', `/cases/${caseId}/reopen`))).toBe('CASE_OPEN');
  });
});

describe('case diary', () => {
  it('records a result and sets the next date in one step', async () => {
    const { caseId } = await addCase(owner);
    const first = (await schedule(caseId, TODAY, 'সাক্ষ্য গ্রহণ')).body.data.id;
    expect((await getCase(caseId)).nextHearing).toEqual({ id: first, date: TODAY, purpose: 'সাক্ষ্য গ্রহণ' });

    const next = { date: day(14), purpose: 'যুক্তিতর্ক' };
    expect((await record(first, { status: 'ADJOURNED', result: 'Time allowed', next })).status).toBe(204);
    expect(await diary(caseId)).toMatchObject([
      { ...next, status: 'SCHEDULED', result: null },
      { id: first, date: TODAY, status: 'ADJOURNED', result: 'Time allowed' },
    ]);
    expect(code(await record(first))).toBe('HEARING_RECORDED');
  });

  it('refuses a result before the day, a next date that is not later, and an unreal date', async () => {
    const { caseId } = await addCase(owner);
    expect(errorPath(await schedule(caseId, '0227-01-05'))).toBe('body.date');
    expect(errorPath(await schedule(caseId, '2027-02-30'))).toBe('body.date');
    const { id } = (await schedule(caseId, day(1))).body.data;
    expect(code(await record(id))).toBe('HEARING_IN_FUTURE');
    await owner.send('patch', `/hearings/${id}`, { date: day(-1) });
    expect(errorPath(await record(id, { next: { date: day(-1), purpose: 'Order' } }))).toBe('body.next.date');
    expect(await diary(caseId)).toMatchObject([{ status: 'SCHEDULED' }]);
  });

  it('never gives a case two next dates, even when sent at the same moment', async () => {
    const { caseId } = await addCase(owner);
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => schedule(caseId, day(i + 1))));
    expect(results.map((res) => code(res) ?? 'saved').sort()).toEqual([...Array(5).fill('NEXT_DATE_EXISTS'), 'saved']);
  });

  it('records a result once when two people send it together', async () => {
    const { caseId } = await addCase(owner);
    const { id } = (await schedule(caseId, TODAY)).body.data;
    const send = () => record(id, { next: { date: day(9), purpose: 'Order' } });
    const codes = (await Promise.all([send(), send(), send()])).map((res) => code(res) ?? 'saved').sort();
    expect(codes).toEqual(['HEARING_RECORDED', 'HEARING_RECORDED', 'saved']);
    expect(await diary(caseId)).toHaveLength(2);
  });

  it('moves a waiting date, and corrects only the text of a recorded one', async () => {
    const { caseId } = await addCase(owner);
    const { id } = (await schedule(caseId, day(2))).body.data;
    const change = (body: object) => owner.send('patch', `/hearings/${id}`, body);
    expect(code(await change({ result: 'Too early' }))).toBe('RESULT_NOT_RECORDED');
    expect((await change({ date: TODAY })).status).toBe(204);
    await record(id);
    expect((await change({ purpose: 'Argument' })).status).toBe(204);
    expect(await diary(caseId)).toMatchObject([{ purpose: 'Argument', result: 'Order given', status: 'HELD' }]);
    expect((await change({ result: 'Corrected' })).status).toBe(204);
    expect(code(await change({ date: day(4) }))).toBe('HEARING_RECORDED');
    expect((await change({})).status).toBe(400);
  });

  it('lists one day, and the past dates that still need a result', async () => {
    const firm = (await signUp()).browser;
    const add = async (date: string) => {
      const { caseId } = await addCase(firm);
      return (await firm.send('post', `/cases/${caseId}/hearings`, { date, purpose: 'Order' })).body.data.id as string;
    };
    const [old, yesterday, today, tomorrow] = [await add(day(-40)), await add(day(-1)), await add(TODAY), await add(day(1))];
    const list = async (query: string) => ids(await firm.send('get', `/hearings?${query}`));
    expect(await list(`from=${TODAY}&to=${TODAY}`)).toEqual([today]);
    expect(await list(`from=${TODAY}`)).toEqual([today, tomorrow]);
    expect(await list('pending=true')).toEqual([old, yesterday]);
    await firm.send('post', `/hearings/${yesterday}/result`, { status: 'HELD', next: null });
    expect(await list('pending=true')).toEqual([old]);
    expect((await firm.send('get', `/hearings?from=${day(1)}&to=${TODAY}`)).status).toBe(400);
  });
});

describe('who can do what', () => {
  it('lets a clerk keep the diary but not close a case, and an accountant only read', async () => {
    const firm = (await signUp()).browser;
    const clerk = (await addMember(firm, 'CLERK')).browser;
    const accountant = (await addMember(firm, 'ACCOUNTANT')).browser;
    const { clientId, caseId } = await addCase(clerk);
    expect((await clerk.send('post', `/cases/${caseId}/hearings`, { date: TODAY, purpose: 'Order' })).status).toBe(201);
    const close = { outcome: 'WON', closedOn: TODAY };
    expect((await clerk.send('post', `/cases/${caseId}/close`, close)).status).toBe(403);

    expect((await accountant.send('get', `/cases/${caseId}`)).status).toBe(200);
    expect((await accountant.send('post', '/clients', { type: 'INDIVIDUAL', name: 'Nobody' })).status).toBe(403);
    expect((await accountant.send('post', '/cases', caseInput(clientId))).status).toBe(403);
    expect((await accountant.send('post', `/cases/${caseId}/hearings`, { date: TODAY, purpose: 'Order' })).status).toBe(403);
  });

  it('closes each module when its feature is off, and keeps reading open after the subscription ends', async () => {
    const firm = (await signUp()).browser;
    const firmId = await firmIdOf(firm);
    const admin = (await signInAdmin()).browser;
    for (const [key, path] of [['CLIENTS', '/clients'], ['CASES', '/cases'], ['HEARINGS', '/hearings']] as const) {
      await admin.send('put', `/admin/firms/${firmId}/features/${key}`, { enabled: false });
      expect(code(await firm.send('get', path)), key).toBe('FEATURE_LOCKED');
      await admin.send('delete', `/admin/firms/${firmId}/features/${key}`);
    }
    const { clientId, caseId } = await addCase(firm);
    const past = new Date(Date.now() - 1000);
    await ownerDb.subscription.update({ where: { firmId }, data: { startsAt: new Date(0), periodEnd: past, graceEndsAt: past } });
    expect((await firm.send('get', `/cases/${caseId}`)).status).toBe(200);
    expect(code(await firm.send('post', '/cases', caseInput(clientId)))).toBe('SUBSCRIPTION_EXPIRED');
  });
});

describe('another firm', () => {
  it('cannot read or change a client, case or hearing, or use them in its own records', async () => {
    const { clientId, caseId } = await addCase(owner, { number: 'SECRET-1', year: 2020 });
    const hearingId = (await schedule(caseId, TODAY)).body.data.id;
    const stranger = (await signUp()).browser;
    const own = await addCase(stranger);
    const ownerUserId = (await owner.send('get', '/auth/me')).body.data.user.id;

    for (const [method, path, body] of [
      ['get', `/clients/${clientId}`, undefined],
      ['put', `/clients/${clientId}`, { type: 'INDIVIDUAL', name: 'Stolen' }],
      ['post', `/clients/${clientId}/archive`, undefined],
      ['post', `/clients/${clientId}/restore`, undefined],
      ['get', `/cases/${caseId}`, undefined],
      ['put', `/cases/${caseId}`, caseInput(own.clientId)],
      ['post', `/cases/${caseId}/close`, { outcome: 'LOST', closedOn: TODAY }],
      ['post', `/cases/${caseId}/reopen`, undefined],
      ['get', `/cases/${caseId}/hearings`, undefined],
      ['post', `/cases/${caseId}/hearings`, { date: TODAY, purpose: 'Order' }],
      ['patch', `/hearings/${hearingId}`, { purpose: 'Stolen' }],
      ['post', `/hearings/${hearingId}/result`, { status: 'HELD', next: null }],
      ['post', '/cases', caseInput(clientId)],
      ['put', `/cases/${own.caseId}`, caseInput(clientId)],
      ['post', '/cases', caseInput(own.clientId, { responsibleId: ownerUserId })],
    ] as const) {
      expect((await stranger.send(method, path, body)).status, `${method} ${path}`).toBe(404);
      expect((await new Browser().send(method, path, body)).status, `signed out: ${method} ${path}`).toBe(401);
    }
    expect(ids(await stranger.send('get', '/clients'))).toEqual([own.clientId]);
    expect(ids(await stranger.send('get', '/cases?search=SECRET'))).toEqual([]);
    expect(ids(await stranger.send('get', '/hearings'))).toEqual([]);
    expect((await getCase(caseId)).status).toBe('OPEN');
  });

  it('is kept apart by the database even when the code forgets the filter', async () => {
    const { clientId, caseId } = await addCase(owner);
    const stranger = (await signUp()).browser;
    const firmId = await firmIdOf(stranger);
    await withFirm(firmId, async (tx) => {
      expect(await tx.client.count()).toBe(0);
      expect(await tx.legalCase.count()).toBe(0);
      expect((await tx.legalCase.updateMany({ data: { note: 'x' } })).count).toBe(0);
    });
    const link = withFirm(firmId, (tx) =>
      tx.legalCase.create({
        data: { firmId, clientId, clientRole: 'PLAINTIFF', opposingParty: 'x', category: 'CIVIL', courtLevel: 'TRIBUNAL' },
      }),
    );
    await expect(link).rejects.toThrow(/foreign key/i);
    const remove = withFirm(await firmIdOf(owner), (tx) => tx.legalCase.deleteMany({ where: { id: caseId } }));
    await expect(remove).rejects.toThrow(/permission denied/);
  });
});

it('writes changes to the activity log without any client data', async () => {
  const firm = (await signUp()).browser;
  const { caseId } = await addCase(firm, { opposingParty: 'Private Person' });
  await firm.send('post', `/cases/${caseId}/hearings`, { date: TODAY, purpose: 'Private purpose' });
  const res = await firm.send('get', '/activity');
  expect(res.body.data.map((item: { action: string }) => item.action)).toEqual([
    'hearing.scheduled', 'case.created', 'client.created', 'firm.created',
  ]);
  expect(res.body.data[0]).toMatchObject({ entityType: 'case', entityId: caseId, metadata: { date: TODAY } });
  expect(res.text).not.toMatch(/Private|Test Client/);
});
