import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { withFirm, withPlatform } from '../../src/config/database.js';
import { sendReminders } from '../../src/modules/reminder/reminder.job.js';
import { addDays, fromDbDate, toDbDate, todayInDhaka } from '../../src/utils/dhaka-time.js';
import { SmsRejected } from '../../src/utils/sms.js';
import { addMember, Browser, caseInput, firmIdOf, newPhone, ownerDb, sent, signInAdmin, signUp } from '../helpers.js';

const day = (offset: number): string => fromDbDate(addDays(toDbDate(todayInDhaka()), offset));
const TOMORROW = day(1);
/** A moment today in Dhaka. */
const at = (time: string): Date => new Date(`${todayInDhaka()}T${time}:00+06:00`);
const NOON = at('12:00');

const code = (res: { body: { error?: { code: string } } }) => res.body.error?.code;
const textsTo = (phone: string) => sent.mock.calls.filter(([to]) => to === phone).map(([, text]) => text);

async function chamber({ on = true, name = 'Reminder Chamber' } = {}) {
  const { browser } = await signUp(name);
  if (on) await browser.send('put', '/reminders/settings', { enabled: true });
  return browser;
}

/** A client with a phone, and a case with a date. */
async function addHearing(browser: Browser, { date = TOMORROW, client = {}, legalCase = {} } = {}) {
  const phone = newPhone();
  const person = { type: 'INDIVIDUAL', name: 'Rahim', phone, ...client };
  const clientId = (await browser.send('post', '/clients', person)).body.data.id as string;
  const caseId = (await browser.send('post', '/cases', caseInput(clientId, { number: '45', year: 2026, ...legalCase }))).body.data.id as string;
  const res = await browser.send('post', `/cases/${caseId}/hearings`, { date, purpose: 'Witness of a secret matter' });
  if (res.status !== 201) throw new Error(`Hearing failed: ${res.text}`);
  return { phone, person, clientId, caseId, hearingId: res.body.data.id as string };
}

const stateOf = async (browser: Browser) =>
  (await browser.send('get', '/reminders/tomorrow')).body.data.map((item: { state: string }) => item.state);
const smsUsed = async (browser: Browser) => (await browser.send('get', '/reminders/settings')).body.data.sms.used as number;

// Test files share one database, and a run looks at every firm. Only the firms of the test at hand may be on.
const switchAllOff = () => ownerDb.firm.updateMany({ data: { remindClients: false } });
beforeEach(switchAllOff);
afterEach(async () => {
  sent.mockReset().mockResolvedValue();
  await switchAllOff();
});

describe('sending reminders', () => {
  it('tells the client the day before, once, without private details', async () => {
    const owner = await chamber({ name: 'রহমান চেম্বার' });
    const { phone, caseId } = await addHearing(owner);
    const later = await addHearing(owner, { date: day(2) });
    const todays = await addHearing(owner, { date: day(0) });
    const [y, m, d] = TOMORROW.split('-');
    const bangla = `${d}/${m}/${y}`.replace(/\d/g, (digit) => '০১২৩৪৫৬৭৮৯'[Number(digit)]!);

    await sendReminders(NOON);
    await sendReminders(at('13:00'));
    expect(textsTo(phone)).toEqual([`আগামীকাল ${bangla} আপনার মামলার তারিখ। মামলা ৪৫/২০২৬, জজ আদালত। - রহমান চেম্বার`]);
    expect([...textsTo(later.phone), ...textsTo(todays.phone)]).toEqual([]);

    const log = (await owner.send('get', '/messages')).body;
    expect(log.meta.total).toBe(1);
    expect(log.data[0]).toMatchObject({ phone, status: 'SENT', hearingDate: TOMORROW, text: textsTo(phone)[0], case: { id: caseId }, client: { name: 'Rahim' }, sentBy: null });
    expect(await stateOf(owner)).toEqual(['SENT']);
  });

  it('sends one message when several servers look at the same time', async () => {
    const owner = await chamber();
    const hearings = [await addHearing(owner), await addHearing(owner), await addHearing(owner)];
    await Promise.all(Array.from({ length: 5 }, () => sendReminders(NOON)));
    for (const { phone } of hearings) expect(textsTo(phone)).toHaveLength(1);
    expect(await ownerDb.smsMessage.count({ where: { firmId: await firmIdOf(owner), status: 'SENT' } })).toBe(3);
  });

  it('sends only between 10 in the morning and 9 at night in Dhaka', async () => {
    const owner = await chamber();
    const { phone } = await addHearing(owner);
    for (const time of ['00:30', '09:59', '21:00', '23:59']) await sendReminders(at(time));
    expect(textsTo(phone)).toEqual([]);
    await sendReminders(at('20:59'));
    expect(textsTo(phone)).toHaveLength(1);
  });

  it('sends again when the hearing moves to another day', async () => {
    const owner = await chamber();
    const { phone, hearingId } = await addHearing(owner);
    await sendReminders(NOON);
    await owner.send('patch', `/hearings/${hearingId}`, { date: day(2) });
    await sendReminders(NOON);
    expect(textsTo(phone)).toHaveLength(1);
    await sendReminders(addDays(NOON, 1));
    expect(textsTo(phone)).toHaveLength(2);
  });

  it('does not announce a date that is being moved at that moment', async () => {
    const owner = await chamber();
    const { phone, hearingId } = await addHearing(owner);
    const running = await ownerDb.$transaction(async (tx) => {
      await tx.hearing.update({ where: { id: hearingId }, data: { date: toDbDate(day(5)) } });
      const promise = sendReminders(NOON);
      await new Promise((resolve) => setTimeout(resolve, 500));
      return { promise };
    });
    await running.promise;
    expect(textsTo(phone)).toEqual([]);
  });

  it('stays silent for a closed case, a client who said no, one without a phone, and a switched-off chamber', async () => {
    const owner = await chamber();
    const closed = await addHearing(owner);
    await owner.send('post', `/cases/${closed.caseId}/close`, { outcome: 'WON', closedOn: day(0) });
    const refused = await addHearing(owner, { client: { smsAllowed: false } });
    await addHearing(owner, { client: { phone: null } });
    const off = await chamber({ on: false });
    const { phone } = await addHearing(off);

    sent.mockClear();
    await sendReminders(NOON);
    expect(sent).not.toHaveBeenCalled();
    expect(textsTo(phone)).toEqual([]);
    expect((await stateOf(owner)).sort()).toEqual(['NOT_ALLOWED', 'NO_PHONE']);
    expect(await stateOf(off)).toEqual(['OFF']);

    await owner.send('put', `/clients/${refused.clientId}`, { ...refused.person, smsAllowed: true });
    await sendReminders(NOON);
    expect(textsTo(refused.phone)).toHaveLength(1);
  });

  it('keeps the choice of a client when an edit does not mention it', async () => {
    const owner = await chamber();
    const { clientId, person } = await addHearing(owner, { client: { smsAllowed: false } });
    await owner.send('put', `/clients/${clientId}`, { type: person.type, name: person.name, phone: person.phone });
    expect((await owner.send('get', `/clients/${clientId}`)).body.data.smsAllowed).toBe(false);
  });

  it('goes on to the next client and the next chamber when one fails', async () => {
    const owner = await chamber();
    const bad = await addHearing(owner);
    const good = await addHearing(owner);
    const other = await addHearing(await chamber());
    sent.mockImplementation((to) => (to === bad.phone ? Promise.reject(new Error('timeout')) : Promise.resolve()));
    await sendReminders(NOON);
    expect(textsTo(good.phone)).toHaveLength(1);
    expect(textsTo(other.phone)).toHaveLength(1);
    expect((await stateOf(owner)).sort()).toEqual(['SENT', 'UNKNOWN']);
    // It may have arrived, so it is not sent again.
    await sendReminders(addDays(NOON, 0.2));
    expect(textsTo(bad.phone)).toHaveLength(1);
  });

  it('tries a refused message three times, ten minutes apart, and counts it once', async () => {
    const owner = await chamber();
    const { phone } = await addHearing(owner);
    const before = await smsUsed(owner);
    sent.mockRejectedValue(new SmsRejected('bad route'));
    await sendReminders(NOON);
    // The database writes the real time, which is before noon when the tests run in the morning.
    await ownerDb.$executeRaw`UPDATE sms_messages SET updated_at = ${NOON} WHERE phone = ${phone}`;
    await sendReminders(NOON);
    expect(textsTo(phone)).toHaveLength(1);
    for (const minutes of [11, 22, 33, 44]) {
      await ownerDb.$executeRaw`UPDATE sms_messages SET updated_at = ${NOON} WHERE phone = ${phone}`;
      await sendReminders(new Date(NOON.getTime() + minutes * 60_000));
    }
    expect(textsTo(phone)).toHaveLength(3);
    expect(await stateOf(owner)).toEqual(['FAILED']);
    expect((await smsUsed(owner)) - before).toBe(2);
  });

  it('does not repeat a message whose server stopped halfway', async () => {
    const owner = await chamber();
    const { phone, hearingId, clientId, caseId } = await addHearing(owner);
    const firmId = await firmIdOf(owner);
    const { id } = await ownerDb.smsMessage.create({
      data: { firmId, hearingId, clientId, caseId, hearingDate: toDbDate(TOMORROW), phone, text: 'x', parts: 1 },
    });
    await sendReminders(NOON);
    expect(await stateOf(owner)).toEqual(['SENDING']);
    await ownerDb.smsMessage.update({ where: { id }, data: { updatedAt: new Date(Date.now() - 11 * 60_000) } });
    await sendReminders(NOON);
    expect(textsTo(phone)).toEqual([]);
    expect(await stateOf(owner)).toEqual(['UNKNOWN']);
  });
});

describe('plan and limits', () => {
  it('counts what the provider charges for, and stops at the monthly limit', async () => {
    const owner = await chamber();
    const firmId = await firmIdOf(owner);
    const admin = (await signInAdmin()).browser;
    await admin.send('put', `/admin/firms/${firmId}/features/SMS`, { enabled: true, limit: 3, reason: 'test' });
    const hearings = [await addHearing(owner), await addHearing(owner)];
    await sendReminders(NOON);
    // Each takes two parts, so only one fits in three.
    expect(hearings.flatMap(({ phone }) => textsTo(phone))).toHaveLength(1);
    expect(await smsUsed(owner)).toBe(2);
    // The second depends on the time of day when this test runs.
    expect((await stateOf(owner)).sort()).toEqual(['SENT', expect.stringMatching(/^(WAITING|TOO_LATE)$/)]);
    await admin.send('put', `/admin/firms/${firmId}/features/SMS`, { enabled: true, limit: 10, reason: 'test' });
    await sendReminders(NOON);
    expect(hearings.map(({ phone }) => textsTo(phone).length)).toEqual([1, 1]);
  });

  it('stops when the subscription ends, the feature is locked, or the firm is suspended', async () => {
    const admin = (await signInAdmin()).browser;
    const expired = await chamber();
    const locked = await chamber();
    const suspended = await chamber();
    const phones = [await addHearing(expired), await addHearing(locked), await addHearing(suspended)].map(({ phone }) => phone);
    await ownerDb.subscription.update({
      where: { firmId: await firmIdOf(expired) },
      data: { startsAt: new Date(0), periodEnd: new Date(1), graceEndsAt: new Date(2) },
    });
    await admin.send('put', `/admin/firms/${await firmIdOf(locked)}/features/COMMUNICATION`, { enabled: false, reason: 'test' });
    await ownerDb.firm.update({ where: { id: await firmIdOf(suspended) }, data: { status: 'SUSPENDED' } });
    await sendReminders(NOON);
    expect(phones.flatMap(textsTo)).toEqual([]);
    expect(code(await locked.send('get', '/reminders/tomorrow'))).toBe('FEATURE_LOCKED');
  });
});

describe('who can use it', () => {
  it('lets only the head of chamber switch it, and writes that down', async () => {
    const owner = await chamber({ on: false });
    const clerk = (await addMember(owner, 'CLERK')).browser;
    const accountant = (await addMember(owner, 'ACCOUNTANT')).browser;
    const set = (browser: Browser, enabled: unknown) => browser.send('put', '/reminders/settings', { enabled });
    expect((await set(clerk, true)).status).toBe(403);
    expect((await set(owner, 'yes')).status).toBe(400);
    expect((await clerk.send('get', '/reminders/settings')).body.data).toMatchObject({ enabled: false, sms: { enabled: true, limit: 30 } });
    expect((await set(owner, true)).status).toBe(204);
    expect((await set(owner, true)).status).toBe(204);
    expect((await clerk.send('get', '/reminders/settings')).body.data.enabled).toBe(true);
    for (const path of ['/reminders/settings', '/reminders/tomorrow', '/messages']) {
      expect((await accountant.send('get', path)).status, path).toBe(403);
      expect((await new Browser().send('get', path)).status, path).toBe(401);
    }
    const log = (await owner.send('get', '/activity')).body.data.map((item: { action: string }) => item.action);
    expect(log.filter((action: string) => action === 'reminders.on')).toHaveLength(1);
  });

  it('keeps one firm out of the messages of another', async () => {
    const owner = await chamber();
    await addHearing(owner);
    await sendReminders(NOON);
    const other = await chamber();
    const firmId = await firmIdOf(owner);
    const otherId = await firmIdOf(other);
    for (const path of ['/reminders/tomorrow', '/messages']) {
      expect((await other.send('get', path)).body, path).toMatchObject({ data: [], meta: { total: 0 } });
    }
    const find = { where: { firmId } };
    expect(await withFirm(otherId, (tx) => tx.smsMessage.findMany(find))).toEqual([]);
    expect(await withPlatform((tx) => tx.smsMessage.findMany(find))).toEqual([]);
    await expect(withFirm(firmId, (tx) => tx.smsMessage.deleteMany(find))).rejects.toThrow(/permission denied/);
    await expect(withFirm(firmId, (tx) => tx.smsMessage.updateMany({ ...find, data: { text: 'changed' } }))).rejects.toThrow(/permission denied/);
  });
});
