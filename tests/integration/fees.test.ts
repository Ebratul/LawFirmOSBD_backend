import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { withFirm } from '../../src/config/database.js';
import { todayInDhaka } from '../../src/utils/dhaka-time.js';
import { addCase, addClient, addMember, Browser, caseInput, firmIdOf, newPhone, ownerDb, signInAdmin, signUp } from '../helpers.js';

const TAKA = 100;
const today = todayInDhaka();

let owner: Browser;
beforeAll(async () => {
  owner = (await signUp('Fee Chamber')).browser;
});

const code = (res: { body: { error?: { code: string } } }) => res.body.error?.code;
const errorPath = (res: { body: { error?: { details?: { path: string }[] } } }) => res.body.error?.details?.[0]?.path;

type Account = { caseId: string } | { clientId: string };

const feeInput = (change = {}) => ({ title: 'Contract fee', amountPoisha: 1000 * TAKA, agreedOn: '2026-01-05', ...change });
const paymentInput = (change = {}) => ({ requestId: randomUUID(), amountPoisha: 300 * TAKA, paidOn: today, method: 'CASH', ...change });

async function addFee(browser: Browser, account: Account, change = {}): Promise<string> {
  const res = await browser.send('post', '/fees', feeInput({ ...account, ...change }));
  if (res.status !== 201) throw new Error(`Fee failed: ${res.text}`);
  return res.body.data.id;
}

const pay = (browser: Browser, account: Account, change = {}) =>
  browser.send('post', '/fee-payments', paymentInput({ ...account, ...change }));

async function paid(browser: Browser, account: Account, change = {}): Promise<string> {
  const res = await pay(browser, account, change);
  if (res.status !== 201) throw new Error(`Payment failed: ${res.text}`);
  return res.body.data.id;
}

const totals = async (browser: Browser, query = '') => (await browser.send('get', `/fees/totals${query}`)).body.data;
const payment = async (browser: Browser, id: string) => (await browser.send('get', `/fee-payments/${id}`)).body.data;

async function caseWithFee(browser = owner) {
  const { caseId, clientId } = await addCase(browser);
  const feeId = await addFee(browser, { caseId });
  return { caseId, clientId, feeId };
}

describe('fees and payments', () => {
  it('counts down what is due as the client pays in parts', async () => {
    const { caseId, feeId } = await caseWithFee();
    await addFee(owner, { caseId }, { title: 'Appearance', amountPoisha: 200 * TAKA });
    const first = await paid(owner, { caseId });
    const last = await paid(owner, { caseId }, { amountPoisha: 900 * TAKA, method: 'BKASH', reference: ' TX9 ', payerName: 'Brother' });

    expect(await totals(owner, `?caseId=${caseId}`)).toEqual({
      agreedPoisha: 1200 * TAKA, paidPoisha: 1200 * TAKA, duePoisha: 0, paidTodayPoisha: 1200 * TAKA, paidThisMonthPoisha: 1200 * TAKA,
    });
    expect(await payment(owner, first)).toMatchObject({
      amountPoisha: 300 * TAKA, duePoisha: 900 * TAKA, paidOn: today, payerName: 'Test Client', reference: null,
      receivedBy: { name: 'Firm Owner' }, case: { id: caseId }, client: null, cancelled: null,
    });
    expect(await payment(owner, last)).toMatchObject({ duePoisha: 0, payerName: 'Brother', method: 'BKASH', reference: 'TX9' });
    const fees = (await owner.send('get', `/fees?caseId=${caseId}`)).body;
    expect(fees.meta.total).toBe(2);
    expect(fees.data.map((fee: { id: string }) => fee.id)).toContain(feeId);
  });

  it('rejects a payment larger than the due amount', async () => {
    const { caseId } = await caseWithFee();
    expect(code(await pay(owner, { caseId }, { amountPoisha: 1000 * TAKA + 1 }))).toBe('PAYMENT_TOO_LARGE');
    await paid(owner, { caseId }, { amountPoisha: 1000 * TAKA });
    expect(code(await pay(owner, { caseId }, { amountPoisha: 1 }))).toBe('PAYMENT_TOO_LARGE');
    expect((await owner.send('get', `/fee-payments?caseId=${caseId}`)).body.meta.total).toBe(1);
  });

  it('keeps receipt numbers in order without gaps, and never takes the same due twice', async () => {
    const { browser } = await signUp();
    const { caseId } = await caseWithFee(browser);
    const results = await Promise.all(Array.from({ length: 6 }, () => pay(browser, { caseId })));
    expect(results.map((res) => res.status).sort()).toEqual([201, 201, 201, 409, 409, 409]);
    const list = (await browser.send('get', '/fee-payments')).body.data;
    expect(list.map((item: { receiptNo: number }) => item.receiptNo).sort()).toEqual([1, 2, 3]);
    expect((await totals(browser)).duePoisha).toBe(100 * TAKA);
  });

  it('saves a payment once when it is sent twice', async () => {
    const { caseId } = await caseWithFee();
    const input = paymentInput({ caseId });
    const tries = await Promise.all([1, 2, 3].map(() => owner.send('post', '/fee-payments', input)));
    expect(tries.map((res) => res.status)).toEqual([201, 201, 201]);
    expect(new Set(tries.map((res) => res.body.data.id)).size).toBe(1);
    expect((await totals(owner, `?caseId=${caseId}`)).paidPoisha).toBe(300 * TAKA);
    expect(code(await owner.send('post', '/fee-payments', { ...input, amountPoisha: 1 }))).toBe('PAYMENT_ALREADY_SAVED');
    const other = await caseWithFee();
    expect(code(await owner.send('post', '/fee-payments', { ...input, caseId: other.caseId }))).toBe('PAYMENT_ALREADY_SAVED');
  });

  it('cancels a payment without removing it or its number', async () => {
    const { caseId } = await caseWithFee();
    const id = await paid(owner, { caseId }, { paidOn: '2026-02-03' });
    const path = `/fee-payments/${id}/cancel`;
    expect(errorPath(await owner.send('post', path, { reason: ' ' }))).toBe('body.reason');
    const tries = await Promise.all([1, 2].map(() => owner.send('post', path, { reason: 'Cheque bounced' })));
    expect(tries.map((res) => res.status)).toEqual([204, 204]);

    expect(await totals(owner, `?caseId=${caseId}`)).toMatchObject({ paidPoisha: 0, duePoisha: 1000 * TAKA });
    const list = (await owner.send('get', `/fee-payments?caseId=${caseId}`)).body;
    expect(list.meta.total).toBe(1);
    expect(list.data[0]).toMatchObject({
      id, amountPoisha: 300 * TAKA, duePoisha: 700 * TAKA, cancelled: { reason: 'Cheque bounced', by: { name: 'Firm Owner' } },
    });
    expect(list.data[0].receiptNo).toBeGreaterThan(0);

    const rows = await ownerDb.feePayment.findMany({ where: { caseId }, orderBy: { id: 'asc' } });
    expect(rows.map((row) => [row.amountPoisha, row.paidOn.toISOString().slice(0, 10)])).toEqual([
      [300 * TAKA, '2026-02-03'], [-300 * TAKA, '2026-02-03'],
    ]);
    expect((await owner.send('get', `/fee-payments/${rows[1]!.id}`)).status).toBe(404);
    expect((await owner.send('post', `/fee-payments/${rows[1]!.id}/cancel`, { reason: 'Again' })).status).toBe(404);
  });

  it('changes and cancels a fee, but not below what was received', async () => {
    const { caseId, feeId } = await caseWithFee();
    const id = await paid(owner, { caseId });
    const put = (change: object) => owner.send('put', `/fees/${feeId}`, feeInput(change));
    expect(code(await put({ amountPoisha: 299 * TAKA }))).toBe('FEE_BELOW_PAID');
    expect((await put({ amountPoisha: 300 * TAKA, title: 'Discounted' })).status).toBe(204);
    expect(await totals(owner, `?caseId=${caseId}`)).toMatchObject({ agreedPoisha: 300 * TAKA, duePoisha: 0 });

    expect(code(await owner.send('post', `/fees/${feeId}/cancel`))).toBe('FEE_BELOW_PAID');
    await owner.send('post', `/fee-payments/${id}/cancel`, { reason: 'Wrong case' });
    expect((await owner.send('post', `/fees/${feeId}/cancel`)).status).toBe(204);
    expect((await owner.send('post', `/fees/${feeId}/cancel`)).status).toBe(204);
    expect(code(await put({}))).toBe('FEE_CANCELLED');
    expect(await totals(owner, `?caseId=${caseId}`)).toMatchObject({ agreedPoisha: 0, duePoisha: 0 });
    expect((await owner.send('get', `/fees?caseId=${caseId}`)).body.data).toEqual([]);
  });

  it('keeps the payer on an old receipt when the client is renamed', async () => {
    const { caseId, clientId } = await caseWithFee();
    const id = await paid(owner, { caseId });
    await owner.send('put', `/clients/${clientId}`, { type: 'INDIVIDUAL', name: 'New Name' });
    expect(await payment(owner, id)).toMatchObject({ payerName: 'Test Client', case: { client: { name: 'New Name' } } });
  });

  it('works after the case is closed, and takes old dues from an archived client', async () => {
    const { caseId, clientId } = await caseWithFee();
    await owner.send('post', `/cases/${caseId}/close`, { outcome: 'WON', closedOn: today });
    await addFee(owner, { caseId }, { title: 'Certified copy' });
    await addFee(owner, { clientId }, { title: 'Advice' });
    expect((await owner.send('post', `/clients/${clientId}/archive`)).status).toBe(204);
    expect((await pay(owner, { caseId })).status).toBe(201);
    expect((await pay(owner, { clientId })).status).toBe(201);
    expect(code(await owner.send('post', '/fees', feeInput({ clientId })))).toBe('CLIENT_ARCHIVED');
  });

  it('rejects bad input', async () => {
    const { caseId, clientId } = await addCase(owner);
    const fee = (change: object) => owner.send('post', '/fees', feeInput({ caseId, ...change }));
    for (const amountPoisha of [0, -5, 1.5, '100', 1_00_00_000 * TAKA + 1]) {
      expect(errorPath(await fee({ amountPoisha })), String(amountPoisha)).toBe('body.amountPoisha');
      expect(errorPath(await pay(owner, { caseId }, { amountPoisha })), String(amountPoisha)).toBe('body.amountPoisha');
    }
    expect(errorPath(await fee({ clientId }))).toBe('body.caseId');
    expect(errorPath(await fee({ caseId: null }))).toBe('body.caseId');
    expect(errorPath(await fee({ title: ' ' }))).toBe('body.title');
    expect(errorPath(await pay(owner, { caseId }, { clientId }))).toBe('body.caseId');
    expect(errorPath(await pay(owner, { caseId }, { paidOn: '2099-01-01' }))).toBe('body.paidOn');
    expect(errorPath(await pay(owner, { caseId }, { method: 'CARD' }))).toBe('body.method');
    expect(errorPath(await pay(owner, { caseId }, { requestId: undefined }))).toBe('body.requestId');
    expect((await pay(owner, { caseId }, { receiptNo: 1 })).status).toBe(400);
    expect((await owner.send('get', '/fee-payments?from=2026-02-01&to=2026-01-01')).status).toBe(400);
  });
});

describe('finding dues and receipts', () => {
  it('lists every account that owes money, the largest first, with a number to call', async () => {
    const { browser } = await signUp();
    const phone = newPhone();
    const clientId = await addClient(browser, { name: 'করিম', phone });
    const caseId = (await browser.send('post', '/cases', caseInput(clientId, { number: '77', year: 2025 }))).body.data.id as string;
    await addFee(browser, { caseId });
    await addFee(browser, { clientId }, { title: 'Advice', amountPoisha: 500 * TAKA });
    const settled = await caseWithFee(browser);
    const settledPayment = await paid(browser, { caseId: settled.caseId }, { amountPoisha: 1000 * TAKA });
    const casePayment = await paid(browser, { caseId }, { paidOn: '2026-03-10' });

    const dues = (await browser.send('get', '/fees/dues')).body;
    expect(dues.meta.total).toBe(2);
    expect(dues.data).toMatchObject([
      { duePoisha: 700 * TAKA, paidPoisha: 300 * TAKA, agreedPoisha: 1000 * TAKA, case: { id: caseId }, client: { id: clientId, phone } },
      { duePoisha: 500 * TAKA, case: null, client: { id: clientId, name: 'করিম', phone } },
    ]);
    const second = (await browser.send('get', '/fees/dues?limit=1&page=2')).body;
    expect(second.data).toHaveLength(1);
    expect(second.data[0].case).toBeNull();
    expect((await browser.send('get', `/fees/dues?clientId=${clientId}`)).body.meta.total).toBe(2);
    expect((await browser.send('get', '/fees/dues?search=77/2025')).body.data).toMatchObject([{ case: { id: caseId } }]);
    expect((await browser.send('get', `/fees/dues?search=${encodeURIComponent('করিম')}`)).body.meta.total).toBe(2);
    expect((await browser.send('get', '/fees/dues?search=nobody')).body.data).toEqual([]);

    expect(await totals(browser)).toMatchObject({ duePoisha: 1200 * TAKA, paidPoisha: 1300 * TAKA, paidTodayPoisha: 1000 * TAKA });
    expect(await totals(browser, `?clientId=${clientId}`)).toMatchObject({ agreedPoisha: 1500 * TAKA, paidPoisha: 300 * TAKA });

    const found = async (query: string) =>
      (await browser.send('get', `/fee-payments?${query}`)).body.data.map((item: { id: string }) => item.id);
    expect(await found('')).toEqual([settledPayment, casePayment]);
    expect(await found(`search=${encodeURIComponent('২')}`)).toEqual([casePayment]);
    expect(await found('search=1')).toEqual([settledPayment]);
    expect(await found('search=77')).toEqual([]);
    expect(await found('search=77/2025')).toEqual([casePayment]);
    expect(await found('from=2026-03-10&to=2026-03-10')).toEqual([casePayment]);
    expect(await found(`clientId=${clientId}&search=1`)).toEqual([casePayment]);
  });

  it('adds up more than a 4-byte number can hold', async () => {
    const { browser } = await signUp();
    const { caseId } = await addCase(browser);
    for (let i = 0; i < 3; i++) await addFee(browser, { caseId }, { amountPoisha: 1_00_00_000 * TAKA });
    const id = await paid(browser, { caseId }, { amountPoisha: 1 });
    expect((await payment(browser, id)).duePoisha).toBe(3 * 1_00_00_000 * TAKA - 1);
    expect((await totals(browser)).duePoisha).toBe(3 * 1_00_00_000 * TAKA - 1);
  });
});

describe('who can see money', () => {
  it('opens the accounts to the head of chamber and the accountant only', async () => {
    const { browser } = await signUp();
    const { caseId } = await caseWithFee(browser);
    const accountant = (await addMember(browser, 'ACCOUNTANT')).browser;
    expect((await pay(accountant, { caseId })).status).toBe(201);
    for (const role of ['LAWYER', 'JUNIOR', 'CLERK'] as const) {
      // A chamber of its own, because the trial plan has room for few people.
      const { browser } = await signUp();
      const { caseId } = await caseWithFee(browser);
      const member = (await addMember(browser, role)).browser;
      for (const path of ['/fees', '/fees/totals', '/fees/dues']) {
        expect((await member.send('get', path)).status, `${role} ${path}`).toBe(403);
      }
      expect((await member.send('post', '/fees', feeInput({ caseId }))).status, role).toBe(403);
    }
  });

  it.each(['LAWYER', 'JUNIOR', 'CLERK'] as const)('lets a %s take money and see only their own receipts', async (role) => {
    const { browser } = await signUp();
    const { caseId, clientId } = await caseWithFee(browser);
    const member = (await addMember(browser, role)).browser;
    const ownersId = await paid(browser, { caseId }, { amountPoisha: 100 * TAKA });
    const due = async (query: string) => (await member.send('get', `/fees/due?${query}`)).body.data;
    expect(await due(`caseId=${caseId}`)).toEqual({ duePoisha: 900 * TAKA });
    expect(await due(`clientId=${clientId}`)).toEqual({ duePoisha: 0 });
    expect((await member.send('get', '/fees/due')).status).toBe(400);

    const id = await paid(member, { caseId });
    expect(await payment(member, id)).toMatchObject({ receiptNo: 2, duePoisha: 600 * TAKA, receivedBy: { name: `Member ${role}` } });
    expect((await member.send('get', `/fee-payments/${ownersId}`)).status).toBe(404);
    for (const query of ['', `?caseId=${caseId}`, `?clientId=${clientId}`, '?search=2']) {
      const list = (await member.send('get', `/fee-payments${query}`)).body;
      expect(list.data.map((item: { id: string }) => item.id), query).toEqual([id]);
      expect(list.meta.total, query).toBe(1);
    }
    expect((await member.send('get', '/fee-payments?search=1')).body.data).toEqual([]);
    expect((await member.send('post', `/fee-payments/${id}/cancel`, { reason: 'Mine' })).status).toBe(403);
    expect((await browser.send('get', '/fee-payments')).body.meta.total).toBe(2);
  });

  it('closes when the feature is switched off', async () => {
    const { browser } = await signUp();
    const admin = (await signInAdmin()).browser;
    await admin.send('put', `/admin/firms/${await firmIdOf(browser)}/features/FEES`, { enabled: false, reason: 'test' });
    expect(code(await browser.send('get', '/fees/totals'))).toBe('FEATURE_LOCKED');
    expect(code(await browser.send('get', '/fee-payments'))).toBe('FEATURE_LOCKED');
  });

  it('hides everything from another firm and from visitors', async () => {
    const { caseId, clientId, feeId } = await caseWithFee();
    const paymentId = await paid(owner, { caseId });
    const other = (await signUp('Other Chamber')).browser;
    const calls: ['get' | 'post' | 'put', string, object?][] = [
      ['post', '/fees', feeInput({ caseId })],
      ['post', '/fees', feeInput({ clientId })],
      ['put', `/fees/${feeId}`, feeInput()],
      ['post', `/fees/${feeId}/cancel`],
      ['post', '/fee-payments', paymentInput({ caseId })],
      ['post', '/fee-payments', paymentInput({ clientId })],
      ['get', `/fee-payments/${paymentId}`],
      ['post', `/fee-payments/${paymentId}/cancel`, { reason: 'Not mine' }],
    ];
    for (const [method, path, body] of calls) {
      expect((await other.send(method, path, body)).status, `${method} ${path}`).toBe(404);
      expect((await new Browser().send(method, path, body)).status, `${method} ${path}`).toBe(401);
    }
    for (const path of ['/fees', '/fees/dues', '/fee-payments']) {
      for (const query of ['', `?caseId=${caseId}`, `?clientId=${clientId}`]) {
        expect((await other.send('get', path + query)).body.data, path + query).toEqual([]);
      }
      expect((await new Browser().send('get', path)).status).toBe(401);
    }
    expect(await totals(other, `?caseId=${caseId}`)).toMatchObject({ agreedPoisha: 0, paidPoisha: 0 });
    expect(await totals(owner, `?caseId=${caseId}`)).toMatchObject({ agreedPoisha: 1000 * TAKA, paidPoisha: 300 * TAKA });
  });

  it('writes who did what, without amounts or names', async () => {
    const { browser } = await signUp();
    const { caseId, feeId } = await caseWithFee(browser);
    const id = await paid(browser, { caseId });
    await browser.send('post', `/fee-payments/${id}/cancel`, { reason: 'Wrong person' });
    const log = (await browser.send('get', '/activity')).body.data.slice(0, 3);
    expect(log).toMatchObject([
      { action: 'payment.cancelled', entityId: id, metadata: { receipt: '1' } },
      { action: 'payment.received', entityId: id, metadata: { receipt: '1' } },
      { action: 'fee.added', entityId: feeId, metadata: {} },
    ]);
  });
});

describe('database rules, when the code has a fault', () => {
  it('never changes or deletes a payment', async () => {
    const { caseId } = await caseWithFee();
    const id = await paid(owner, { caseId });
    const firmId = await firmIdOf(owner);
    const change = withFirm(firmId, (tx) => tx.feePayment.updateMany({ where: { id }, data: { amountPoisha: 1 } }));
    await expect(change).rejects.toThrow(/permission denied/);
    await expect(withFirm(firmId, (tx) => tx.feePayment.deleteMany({ where: { id } }))).rejects.toThrow(/permission denied/);
    await expect(withFirm(firmId, (tx) => tx.fee.deleteMany({ where: { caseId } }))).rejects.toThrow(/permission denied/);
  });

  it('refuses a link to the case of another firm, and money without an account', async () => {
    const { caseId } = await addCase(owner);
    const firmId = await firmIdOf((await signUp()).browser);
    const create = (data: object) =>
      withFirm(firmId, (tx) => tx.fee.create({ data: { firmId, title: 'x', amountPoisha: 1, agreedOn: new Date(), ...data } }));
    await expect(create({ caseId })).rejects.toThrow(/foreign key/i);
    await expect(create({})).rejects.toThrow(/fees_one_account/);
  });
});
