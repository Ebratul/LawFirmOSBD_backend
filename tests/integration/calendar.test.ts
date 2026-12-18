import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { withFirm } from '../../src/config/database.js';
import { fromDbDate, todayInDhaka } from '../../src/utils/dhaka-time.js';
import { addCase, addClient, addMember, Browser, firmIdOf, ownerDb, signInAdmin, signUp } from '../helpers.js';

const day = (offset: number) => fromDbDate(new Date(Date.parse(todayInDhaka()) + offset * 86_400_000));
const TODAY = day(0);

let owner: Browser;
beforeAll(async () => {
  owner = (await signUp('Calendar Chamber')).browser;
});

const code = (res: { body: { error?: { code: string } } }) => res.body.error?.code;
const errorPath = (res: { body: { error?: { details?: { path: string }[] } } }) => res.body.error?.details?.[0]?.path;
const ids = (res: { body: { data: { id: string }[] } }) => res.body.data.map((item) => item.id);
const userIdOf = async (browser: Browser): Promise<string> => (await browser.send('get', '/auth/me')).body.data.user.id;

async function add(browser: Browser, path: '/tasks' | '/appointments', change = {}): Promise<string> {
  const base = path === '/tasks' ? { title: 'Collect the copy' } : { title: 'Meeting', date: TODAY, startTime: '17:30' };
  const res = await browser.send('post', path, { ...base, ...change });
  if (res.status !== 201) throw new Error(`${path} failed: ${res.text}`);
  return res.body.data.id;
}

describe('tasks', () => {
  it('saves a task with its person and case, and shows both', async () => {
    const { caseId } = await addCase(owner);
    const assigneeId = await userIdOf(owner);
    const id = await add(owner, '/tasks', { title: ' নকল তোলা ', caseId, assigneeId, dueOn: day(2), urgent: true });
    const [task] = (await owner.send('get', `/tasks?caseId=${caseId}`)).body.data;
    expect(task).toMatchObject({
      id, title: 'নকল তোলা', dueOn: day(2), urgent: true, status: 'TODO', finishedAt: null,
      assignee: { userId: assigneeId, name: 'Firm Owner' }, case: { id: caseId, client: { name: 'Test Client' } },
    });
  });

  it('puts the nearest day first, urgent before others, and tasks without a day last', async () => {
    const firm = (await signUp()).browser;
    const none = await add(firm, '/tasks');
    const later = await add(firm, '/tasks', { dueOn: day(5) });
    const soon = await add(firm, '/tasks', { dueOn: day(1) });
    const soonUrgent = await add(firm, '/tasks', { dueOn: day(1), urgent: true });
    const late = await add(firm, '/tasks', { dueOn: day(-1) });
    expect(ids(await firm.send('get', '/tasks'))).toEqual([late, soonUrgent, soon, later, none]);
    expect(ids(await firm.send('get', '/tasks?overdue=true'))).toEqual([late]);
    expect(ids(await firm.send('get', `/tasks?dueOn=${day(5)}`))).toEqual([later]);
    await add(firm, '/tasks', { dueOn: TODAY });
    expect(ids(await firm.send('get', '/tasks?overdue=true'))).toEqual([late]);
  });

  it('can be done, opened again and cancelled, and logs a repeated click once', async () => {
    const firm = (await signUp()).browser;
    const id = await add(firm, '/tasks', { dueOn: day(-2) });
    const set = (status: string) => firm.send('put', `/tasks/${id}/status`, { status });
    const change = () => firm.send('put', `/tasks/${id}`, { title: 'New title' });
    await Promise.all([set('DONE'), set('DONE'), set('DONE')]);
    expect(ids(await firm.send('get', '/tasks'))).toEqual([]);
    expect(ids(await firm.send('get', '/tasks?overdue=true'))).toEqual([]);
    expect((await firm.send('get', '/tasks?status=DONE')).body.data[0].finishedAt).not.toBeNull();
    expect(code(await change())).toBe('TASK_FINISHED');
    await set('TODO');
    expect((await change()).status).toBe(204);
    await set('CANCELLED');
    expect((await firm.send('get', '/tasks?status=CANCELLED')).body.data).toMatchObject([{ id, title: 'New title' }]);
    const actions = (await firm.send('get', '/activity')).body.data.map((item: { action: string }) => item.action);
    expect(actions).toEqual(['task.cancelled', 'task.updated', 'task.reopened', 'task.done', 'task.created', 'firm.created']);
  });

  it('can be given only to someone active, and stays with a person who leaves', async () => {
    const firm = (await signUp()).browser;
    const junior = await addMember(firm, 'JUNIOR');
    const assigneeId = await userIdOf(junior.browser);
    const id = await add(firm, '/tasks', { assigneeId });
    expect(ids(await junior.browser.send('get', `/tasks?assigneeId=${assigneeId}`))).toEqual([id]);
    await firm.send('patch', `/members/${junior.memberId}`, { status: 'DISABLED' });
    expect(code(await firm.send('post', '/tasks', { title: 'Another', assigneeId }))).toBe('MEMBER_NOT_FOUND');
    expect((await firm.send('put', `/tasks/${id}`, { title: 'Same person', assigneeId })).status).toBe(204);
  });

  it('rejects bad input', async () => {
    const send = (body: object) => owner.send('post', '/tasks', { title: 'Good title', ...body });
    expect(errorPath(await send({ title: ' ' }))).toBe('body.title');
    expect(errorPath(await send({ dueOn: '2027-02-30' }))).toBe('body.dueOn');
    expect((await send({ status: 'DONE' })).status).toBe(400);
  });
});

describe('appointments', () => {
  it('saves, sorts by time, changes and cancels', async () => {
    const firm = (await signUp()).browser;
    const evening = await add(firm, '/appointments', { startTime: '18:00', endTime: '18:30', place: 'Chamber' });
    const morning = await add(firm, '/appointments', { startTime: '09:05' });
    const list = () => firm.send('get', `/appointments?from=${TODAY}&to=${TODAY}`);
    expect(ids(await list())).toEqual([morning, evening]);
    const change = { title: 'Moved', date: day(1), startTime: '10:00' };
    expect((await firm.send('put', `/appointments/${morning}`, change)).status).toBe(204);
    expect((await list()).body.data).toMatchObject([{ id: evening, endTime: '18:30', place: 'Chamber' }]);
    expect((await firm.send('post', `/appointments/${evening}/cancel`)).status).toBe(204);
    expect(ids(await list())).toEqual([]);
    expect((await firm.send('post', `/appointments/${evening}/cancel`)).status).toBe(404);
    expect((await firm.send('put', `/appointments/${evening}`, change)).status).toBe(404);
  });

  it('finds the appointments of a client, also through a case', async () => {
    const { clientId, caseId } = await addCase(owner);
    const direct = await add(owner, '/appointments', { clientId, startTime: '08:00' });
    const throughCase = await add(owner, '/appointments', { caseId, startTime: '09:00' });
    expect(ids(await owner.send('get', `/appointments?clientId=${clientId}`))).toEqual([direct, throughCase]);
    expect(ids(await owner.send('get', `/appointments?caseId=${caseId}`))).toEqual([throughCase]);
  });

  it('rejects an unreal time, an end before the start, and an archived client', async () => {
    const send = (body: object) =>
      owner.send('post', '/appointments', { title: 'Meeting', date: TODAY, startTime: '10:00', ...body });
    expect(errorPath(await send({ startTime: '25:00' }))).toBe('body.startTime');
    expect(errorPath(await send({ startTime: '9:00' }))).toBe('body.startTime');
    expect(errorPath(await send({ endTime: '10:00' }))).toBe('body.endTime');
    const clientId = await addClient(owner);
    await owner.send('post', `/clients/${clientId}/archive`);
    expect(code(await send({ clientId }))).toBe('CLIENT_ARCHIVED');
  });
});

describe('calendar', () => {
  it('counts hearings, appointments and waiting tasks by day, and follows every change', async () => {
    const firm = (await signUp()).browser;
    const me = await userIdOf(firm);
    const { caseId } = await addCase(firm, { responsibleId: me });
    const other = await addCase(firm);
    const hearing = (await firm.send('post', `/cases/${caseId}/hearings`, { date: day(1), purpose: 'Order' })).body.data.id;
    await firm.send('post', `/cases/${other.caseId}/hearings`, { date: day(1), purpose: 'Order' });
    await add(firm, '/appointments', { memberId: me });
    await add(firm, '/tasks', { dueOn: TODAY });
    await add(firm, '/tasks');
    const done = await add(firm, '/tasks', { dueOn: TODAY });
    await firm.send('put', `/tasks/${done}/status`, { status: 'DONE' });

    const get = async (extra = '') => (await firm.send('get', `/calendar?from=${day(-5)}&to=${day(5)}${extra}`)).body.data;
    expect(await get()).toEqual([
      { date: TODAY, hearings: 0, appointments: 1, tasks: 1 },
      { date: day(1), hearings: 2, appointments: 0, tasks: 0 },
    ]);
    expect(await get(`&memberId=${me}`)).toEqual([
      { date: TODAY, hearings: 0, appointments: 1, tasks: 0 },
      { date: day(1), hearings: 1, appointments: 0, tasks: 0 },
    ]);
    await firm.send('patch', `/hearings/${hearing}`, { date: day(3) });
    await firm.send('post', `/cases/${other.caseId}/close`, { outcome: 'WON', closedOn: TODAY });
    expect((await get()).slice(1)).toEqual([{ date: day(3), hearings: 1, appointments: 0, tasks: 0 }]);
  });

  it('accepts at most 62 days', async () => {
    const send = (to: string) => owner.send('get', `/calendar?from=2027-01-01&to=${to}`);
    expect((await send('2027-03-03')).status).toBe(200);
    expect((await send('2027-03-04')).status).toBe(400);
    expect((await send('2026-12-31')).status).toBe(400);
  });

  it('leaves out what the firm does not have, and closes with its own feature', async () => {
    const firm = (await signUp()).browser;
    const firmId = await firmIdOf(firm);
    const admin = (await signInAdmin()).browser;
    await add(firm, '/tasks', { dueOn: TODAY });
    await add(firm, '/appointments');
    const off = (key: string) => admin.send('put', `/admin/firms/${firmId}/features/${key}`, { enabled: false });
    const calendar = () => firm.send('get', `/calendar?from=${TODAY}&to=${TODAY}`);
    await off('TASKS');
    expect(code(await firm.send('get', '/tasks'))).toBe('FEATURE_LOCKED');
    expect((await calendar()).body.data).toEqual([{ date: TODAY, hearings: 0, appointments: 1, tasks: 0 }]);
    await off('CALENDAR');
    expect(code(await calendar())).toBe('FEATURE_LOCKED');
    expect(code(await firm.send('get', '/appointments'))).toBe('FEATURE_LOCKED');
  });
});

it('lets an accountant do tasks but not change appointments, and blocks changes after the subscription ends', async () => {
  const firm = (await signUp()).browser;
  const accountant = (await addMember(firm, 'ACCOUNTANT')).browser;
  await add(accountant, '/tasks');
  expect((await accountant.send('get', '/appointments')).status).toBe(200);
  expect((await accountant.send('post', '/appointments', { title: 'No', date: TODAY, startTime: '10:00' })).status).toBe(403);
  const past = new Date(Date.now() - 1000);
  await ownerDb.subscription.update({
    where: { firmId: await firmIdOf(firm) },
    data: { startsAt: new Date(0), periodEnd: past, graceEndsAt: past },
  });
  expect((await firm.send('get', '/tasks')).status).toBe(200);
  expect(code(await firm.send('post', '/tasks', { title: 'Late' }))).toBe('SUBSCRIPTION_EXPIRED');
});

describe('another firm', () => {
  it('cannot read or change anything, or use it in its own records', async () => {
    const { clientId, caseId } = await addCase(owner);
    const ownerId = await userIdOf(owner);
    const task = await add(owner, '/tasks', { dueOn: TODAY });
    const appointment = await add(owner, '/appointments');
    const stranger = (await signUp()).browser;
    const [ownTask, ownAppointment] = [await add(stranger, '/tasks'), await add(stranger, '/appointments', { date: day(40) })];
    const meeting = { title: 'Meeting', date: TODAY, startTime: '10:00' };

    for (const [method, path, body] of [
      ['put', `/tasks/${task}`, { title: 'Stolen' }],
      ['put', `/tasks/${task}/status`, { status: 'DONE' }],
      ['post', '/tasks', { title: 'Link', caseId }],
      ['post', '/tasks', { title: 'Link', assigneeId: ownerId }],
      ['put', `/tasks/${ownTask}`, { title: 'Link', caseId }],
      ['put', `/appointments/${appointment}`, meeting],
      ['post', `/appointments/${appointment}/cancel`, undefined],
      ['post', '/appointments', { ...meeting, clientId }],
      ['post', '/appointments', { ...meeting, caseId }],
      ['post', '/appointments', { ...meeting, memberId: ownerId }],
      ['put', `/appointments/${ownAppointment}`, { ...meeting, clientId }],
      ['put', `/tasks/${randomUUID()}/status`, { status: 'DONE' }],
    ] as const) {
      expect((await stranger.send(method, path, body)).status, `${method} ${path}`).toBe(404);
      expect((await new Browser().send(method, path, body)).status, `signed out: ${method} ${path}`).toBe(401);
    }
    expect(ids(await stranger.send('get', '/tasks'))).toEqual([ownTask]);
    expect(ids(await stranger.send('get', '/appointments'))).toEqual([ownAppointment]);
    expect(ids(await stranger.send('get', `/tasks?caseId=${caseId}`))).toEqual([]);
    expect((await stranger.send('get', `/calendar?from=${TODAY}&to=${TODAY}`)).body.data).toEqual([]);
    for (const path of ['/tasks', '/appointments', `/calendar?from=${TODAY}&to=${TODAY}`]) {
      expect((await new Browser().send('get', path)).status, path).toBe(401);
    }
  });

  it('is kept apart by the database even when the code forgets the filter', async () => {
    const { caseId } = await addCase(owner);
    await add(owner, '/tasks', { caseId });
    const firmId = await firmIdOf((await signUp()).browser);
    const seen = await withFirm(firmId, async (tx) => [await tx.task.count(), await tx.appointment.count()]);
    expect(seen).toEqual([0, 0]);
    const link = withFirm(firmId, (tx) => tx.task.create({ data: { firmId, title: 'x', caseId } }));
    await expect(link).rejects.toThrow(/foreign key/i);
  });
});
