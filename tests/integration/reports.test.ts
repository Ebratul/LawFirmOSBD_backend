import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { toDbDate, todayInDhaka } from '../../src/utils/dhaka-time.js';
import { addCase, addClient, addMember, Browser, caseInput, firmIdOf, ownerDb, signInAdmin, signUp } from '../helpers.js';

const TAKA = 100;
const today = todayInDhaka();
const thisMonth = today.slice(0, 7);
const code = (res: { body: { error?: { code: string } } }) => res.body.error?.code;

const report = async (browser: Browser, month?: string) =>
  (await browser.send('get', `/reports/month${month ? `?month=${month}` : ''}`)).body.data;

async function ok<T extends { status: number; text: string; body: { data: { id: string } } }>(promise: Promise<T>): Promise<string> {
  const res = await promise;
  if (res.status >= 300) throw new Error(res.text);
  return res.body.data?.id;
}

const addFee = (browser: Browser, caseId: string, agreedOn: string, taka = 1000) =>
  ok(browser.send('post', '/fees', { caseId, title: 'Contract', amountPoisha: taka * TAKA, agreedOn }));
const pay = (browser: Browser, caseId: string, taka: number, paidOn: string, method = 'CASH') =>
  ok(browser.send('post', '/fee-payments', { requestId: randomUUID(), caseId, amountPoisha: taka * TAKA, paidOn, method }));
const addOldHearing = async (browser: Browser, caseId: string, date: string, status: 'HELD' | 'ADJOURNED' | 'SCHEDULED' | 'CANCELLED') =>
  ownerDb.hearing.create({ data: { firmId: await firmIdOf(browser), caseId, date: toDbDate(date), purpose: 'x', status } });

describe('the month report', () => {
  it('counts hearings by their day, the first and last of the month included', async () => {
    const { browser } = await signUp();
    const { caseId } = await addCase(browser);
    const other = (await addCase(browser)).caseId;
    await addOldHearing(browser, caseId, '2026-01-31', 'HELD');
    await addOldHearing(browser, caseId, '2026-02-01', 'HELD');
    await addOldHearing(browser, caseId, '2026-02-10', 'ADJOURNED');
    await addOldHearing(browser, caseId, '2026-02-11', 'CANCELLED');
    await addOldHearing(browser, caseId, '2026-02-28', 'SCHEDULED');
    await addOldHearing(browser, caseId, '2026-03-01', 'HELD');
    await addOldHearing(browser, other, '2099-05-02', 'SCHEDULED');
    const { current, previous } = await report(browser, '2026-02');
    expect(current).toMatchObject({ month: '2026-02', work: { hearings: { held: 1, adjourned: 1, noResult: 1, upcoming: 0 } } });
    expect(previous).toMatchObject({ month: '2026-01', work: { hearings: { held: 1, adjourned: 0, noResult: 0, upcoming: 0 } } });
    expect((await report(browser, '2099-05')).current.work.hearings).toEqual({ held: 0, adjourned: 0, noResult: 0, upcoming: 1 });
    expect((await report(browser, '2026-01')).previous.month).toBe('2025-12');
  });

  it('counts new clients and cases from midnight in Dhaka, and closed cases by outcome', async () => {
    const { browser } = await signUp();
    const cases = [await addCase(browser), await addCase(browser), await addCase(browser)];
    // 00:30 on 1 February in Dhaka is still 31 January in UTC.
    const set = (index: number, createdAt: string) =>
      ownerDb.legalCase.update({ where: { id: cases[index]!.caseId }, data: { createdAt: new Date(createdAt) } });
    await set(0, '2026-01-31T18:30:00Z');
    await set(1, '2026-01-31T17:30:00Z');
    await browser.send('post', `/cases/${cases[0]!.caseId}/close`, { outcome: 'WON', closedOn: '2026-02-28' });
    await browser.send('post', `/cases/${cases[1]!.caseId}/close`, { outcome: 'SETTLED', closedOn: '2026-02-01' });
    const february = (await report(browser, '2026-02')).current.work;
    expect(february).toMatchObject({ casesAdded: 1, clientsAdded: 0, casesClosed: 2 });
    expect(february.outcomes).toEqual(expect.arrayContaining([{ outcome: 'WON', count: 1 }, { outcome: 'SETTLED', count: 1 }]));
    expect((await report(browser)).current).toMatchObject({ month: thisMonth, work: { casesAdded: 1, clientsAdded: 3, casesClosed: 0 } });

    await browser.send('post', `/cases/${cases[0]!.caseId}/reopen`);
    expect((await report(browser, '2026-02')).current.work).toMatchObject({ casesClosed: 1, outcomes: [{ outcome: 'SETTLED', count: 1 }] });
  });

  it('adds up money by method and by who took it, without cancelled ones', async () => {
    const { browser } = await signUp();
    const clerk = (await addMember(browser, 'CLERK')).browser;
    const { caseId } = await addCase(browser);
    await addFee(browser, caseId, '2026-01-31', 5000);
    const wrongFee = await addFee(browser, caseId, '2026-02-01', 70);
    await addFee(browser, caseId, '2026-02-28', 300);
    await browser.send('post', `/fees/${wrongFee}/cancel`);
    await pay(browser, caseId, 10, '2026-01-31');
    await pay(browser, caseId, 200, '2026-02-01', 'BKASH');
    await pay(clerk, caseId, 500, '2026-02-28');
    const wrong = await pay(clerk, caseId, 40, '2026-02-10');
    await browser.send('post', `/fee-payments/${wrong}/cancel`, { reason: 'Wrong amount' });
    await pay(browser, caseId, 1, '2026-03-01');

    const { current, previous } = await report(browser, '2026-02');
    expect(current.money).toEqual({
      receivedPoisha: 700 * TAKA,
      agreedPoisha: 300 * TAKA,
      methods: [{ method: 'CASH', count: 1, amountPoisha: 500 * TAKA }, { method: 'BKASH', count: 1, amountPoisha: 200 * TAKA }],
      receivers: [
        { person: { userId: expect.any(String), name: 'Member CLERK' }, count: 1, amountPoisha: 500 * TAKA },
        { person: { userId: expect.any(String), name: 'Firm Owner' }, count: 1, amountPoisha: 200 * TAKA },
      ],
    });
    expect(previous.money).toMatchObject({ receivedPoisha: 10 * TAKA, agreedPoisha: 5000 * TAKA });
  });

  it('agrees with the fees page about this month, also above 4 bytes', async () => {
    const { browser } = await signUp();
    const { caseId } = await addCase(browser);
    const crore = 1_00_00_000;
    for (let i = 0; i < 3; i++) {
      await addFee(browser, caseId, today, crore);
      await pay(browser, caseId, crore, today);
    }
    const { paidThisMonthPoisha } = (await browser.send('get', '/fees/totals')).body.data;
    expect((await report(browser)).current.money).toMatchObject({ receivedPoisha: paidThisMonthPoisha, agreedPoisha: 3 * crore * TAKA });
    expect(paidThisMonthPoisha).toBe(3 * crore * TAKA);
  });

  it('rejects a month that does not exist', async () => {
    const { browser } = await signUp();
    for (const month of ['2026-13', '2026-00', '2026-1', '1812-01', 'x', '2026-02-01']) {
      expect((await browser.send('get', `/reports/month?month=${month}`)).status, month).toBe(400);
    }
  });
});

describe('open cases', () => {
  it('counts them by kind, court and responsible person, without closed ones', async () => {
    const { browser } = await signUp();
    const userId = (await browser.send('get', '/auth/me')).body.data.user.id as string;
    const clientId = await addClient(browser);
    const add = (change: object) => ok(browser.send('post', '/cases', caseInput(clientId, change)));
    await add({ responsibleId: userId });
    await add({ responsibleId: userId });
    await add({ category: 'CRIMINAL', courtLevel: 'MAGISTRATE_COURT' });
    const closed = await add({ category: 'FAMILY' });
    await browser.send('post', `/cases/${closed}/close`, { outcome: 'LOST', closedOn: today });
    expect((await browser.send('get', '/reports/open-cases')).body.data).toEqual({
      total: 3,
      categories: [{ category: 'CIVIL', count: 2 }, { category: 'CRIMINAL', count: 1 }],
      courtLevels: [{ courtLevel: 'JUDGE_COURT', count: 2 }, { courtLevel: 'MAGISTRATE_COURT', count: 1 }],
      responsible: [{ person: { userId, name: 'Firm Owner' }, count: 2 }, { person: null, count: 1 }],
    });
  });
});

describe('who can read reports', () => {
  it('shows the work to lawyers without money, and nothing to juniors and clerks', async () => {
    const { browser } = await signUp();
    const lawyer = (await addMember(browser, 'LAWYER')).browser;
    const { current, previous } = await report(lawyer);
    expect(current.work).not.toBeNull();
    expect([current.money, previous.money]).toEqual([null, null]);
    const accountant = (await addMember(browser, 'ACCOUNTANT')).browser;
    expect((await report(accountant)).current.money).toMatchObject({ receivedPoisha: 0, methods: [], receivers: [] });
    const other = (await signUp()).browser;
    for (const role of ['JUNIOR', 'CLERK'] as const) {
      const member = (await addMember(other, role)).browser;
      for (const path of ['month', 'open-cases']) expect((await member.send('get', `/reports/${path}`)).status, role).toBe(403);
    }
    for (const path of ['month', 'open-cases']) expect((await new Browser().send('get', `/reports/${path}`)).status).toBe(401);
  });

  it('leaves out the part of a locked feature', async () => {
    const { browser } = await signUp();
    const admin = (await signInAdmin()).browser;
    const firmId = await firmIdOf(browser);
    const lock = (key: string) => admin.send('put', `/admin/firms/${firmId}/features/${key}`, { enabled: false, reason: 'test' });
    await lock('HEARINGS');
    await lock('FEES');
    expect((await report(browser)).current).toMatchObject({ work: { hearings: null, casesAdded: 0 }, money: null });
    await lock('CASES');
    expect((await report(browser)).current).toMatchObject({ work: null, money: null });
    expect(code(await browser.send('get', '/reports/open-cases'))).toBe('FEATURE_LOCKED');
    await lock('REPORTS');
    expect(code(await browser.send('get', '/reports/month'))).toBe('FEATURE_LOCKED');
  });

  it('never counts the work or money of another firm', async () => {
    const { browser } = await signUp();
    const { caseId } = await addCase(browser);
    await addFee(browser, caseId, today);
    await pay(browser, caseId, 100, today);
    const other = (await signUp('Other Chamber')).browser;
    const { work, money } = (await report(other)).current;
    expect(work).toMatchObject({ casesAdded: 0, clientsAdded: 0, casesClosed: 0 });
    expect(money).toEqual({ receivedPoisha: 0, agreedPoisha: 0, methods: [], receivers: [] });
    expect((await other.send('get', '/reports/open-cases')).body.data).toEqual({ total: 0, categories: [], courtLevels: [], responsible: [] });
  });
});
