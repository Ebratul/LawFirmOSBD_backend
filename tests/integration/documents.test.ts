import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { withFirm } from '../../src/config/database.js';
import { storedSize } from '../../src/utils/storage.js';
import { addCase, addClient, addMember, Browser, firmIdOf, ownerDb, signInAdmin, signUp } from '../helpers.js';

const PDF = Buffer.from('%PDF-1.7\nA court order');
const MB = 1024 * 1024;

let owner: Browser;
beforeAll(async () => {
  owner = (await signUp('Document Chamber')).browser;
});

const code = (res: { body: { error?: { code: string } } }) => res.body.error?.code;
const errorPath = (res: { body: { error?: { details?: { path: string }[] } } }) => res.body.error?.details?.[0]?.path;
const ids = (res: { body: { data: { id: string }[] } }) => res.body.data.map((item) => item.id);

const input = (change = {}) => ({ title: 'Order', category: 'ORDER', fileName: 'order.pdf', size: PDF.length, ...change });

interface Started {
  id: string;
  upload: { url: string; headers: Record<string, string> };
}

async function start(browser: Browser, change = {}): Promise<Started> {
  const res = await browser.send('post', '/documents', input(change));
  if (res.status !== 201) throw new Error(`Upload failed: ${res.text}`);
  return res.body.data;
}

const put = async ({ upload }: Started, content: Buffer, headers = {}) =>
  (await fetch(upload.url, { method: 'PUT', body: new Uint8Array(content), headers: { ...upload.headers, ...headers } })).status;

const finish = (browser: Browser, id: string) => browser.send('post', `/documents/${id}/finish`);

async function add(browser: Browser, change = {}, content = PDF): Promise<string> {
  const started = await start(browser, { size: content.length, ...change });
  expect(await put(started, content)).toBe(200);
  const res = await finish(browser, started.id);
  if (res.status !== 204) throw new Error(`Finish failed: ${res.text}`);
  return started.id;
}

const limitStorage = async (browser: Browser, limit: number) => {
  const admin = (await signInAdmin()).browser;
  const path = `/admin/firms/${await firmIdOf(browser)}/features/STORAGE_MB`;
  expect((await admin.send('put', path, { enabled: true, limit, reason: 'test' })).status).toBeLessThan(300);
};

describe('uploading', () => {
  it('keeps a file private, shows it, and returns it under its Bangla name', async () => {
    const { caseId } = await addCase(owner);
    const started = await start(owner, { caseId, title: ' আদেশের নকল ', fileName: 'আদেশ (১).pdf' });
    expect(ids(await owner.send('get', `/documents?caseId=${caseId}`))).toEqual([]);
    expect((await owner.send('get', `/documents/${started.id}/file`)).status).toBe(404);
    expect(code(await finish(owner, started.id))).toBe('UPLOAD_MISSING');
    expect(await put(started, PDF)).toBe(200);
    expect((await finish(owner, started.id)).status).toBe(204);
    expect((await finish(owner, started.id)).status).toBe(204);

    const list = (await owner.send('get', `/documents?caseId=${caseId}`)).body.data;
    expect(list).toMatchObject([
      { id: started.id, title: 'আদেশের নকল', size: PDF.length, canPreview: true, case: { id: caseId }, client: null, uploadedBy: { name: 'Firm Owner' } },
    ]);
    const open = await owner.send('get', `/documents/${started.id}/file`);
    expect(open.status).toBe(302);
    expect(open.headers['cache-control']).toBe('no-store');
    const file = await fetch(open.headers.location!);
    expect(Buffer.from(await file.arrayBuffer())).toEqual(PDF);
    expect(file.headers.get('content-type')).toBe('application/pdf');
    expect(file.headers.get('content-disposition')).toMatch(/^inline;.*UTF-8''%E0%A6%86.*%28%E0%A7%A7%29\.pdf$/);
    const download = await owner.send('get', `/documents/${started.id}/file?download=true`);
    expect((await fetch(download.headers.location!)).headers.get('content-disposition')).toMatch(/^attachment;/);
    expect((await fetch(open.headers.location!.split('?')[0]!)).status).toBe(403);

    const actions = (await owner.send('get', '/activity')).body.data.filter((item: { entityId: string }) => item.entityId === started.id);
    expect(actions).toMatchObject([{ action: 'document.uploaded', metadata: {} }]);
  });

  it('gives a link for one file only: not larger, not another type, not twice', async () => {
    const started = await start(owner);
    expect(await put(started, Buffer.concat([PDF, PDF]))).toBe(403);
    expect(await put(started, PDF, { 'content-type': 'text/html' })).toBe(403);
    expect(await put(started, PDF, { 'if-none-match': 'x' })).toBe(403);
    expect(await put(started, PDF)).toBe(200);
    expect(await put(started, Buffer.from('x'.repeat(PDF.length)))).toBe(412);
  });

  it.each([
    ['a program named .pdf', 'order.pdf', Buffer.from('MZ this is a program')],
    ['a web page named .jpg', 'photo.JPG', Buffer.from('<script>alert(1)</script>')],
    ['a plain ZIP named .docx', 'letter.docx', Buffer.from('PK\x03\x04 photos/cat.jpg')],
    ['a PDF named .doc', 'letter.doc', PDF],
  ])('refuses %s and removes it', async (_name, fileName, content) => {
    const started = await start(owner, { fileName, size: content.length });
    await put(started, content);
    expect(code(await finish(owner, started.id))).toBe('FILE_TYPE_MISMATCH');
    expect(await storedSize(`firms/${await firmIdOf(owner)}/${started.id}`)).toBeUndefined();
    expect((await finish(owner, started.id)).status).toBe(404);
  });

  it.each([
    ['photo.jpeg', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]), 'inline'],
    ['scan.PNG', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]), 'inline'],
    ['old.doc', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 1]), 'attachment'],
    ['new.docx', Buffer.from('PK\x03\x04 [Content_Types].xml word/document.xml'), 'attachment'],
  ])('accepts %s', async (fileName, content, kind) => {
    const id = await add(owner, { fileName }, content);
    const { location } = (await owner.send('get', `/documents/${id}/file`)).headers;
    expect((await fetch(location!)).headers.get('content-disposition')).toContain(kind);
  });

  it('rejects bad input', async () => {
    const send = (change: object) => owner.send('post', '/documents', input(change));
    for (const fileName of ['virus.exe', 'page.html', 'image.svg', 'order.pdf.exe', 'noextension', '.']) {
      expect(errorPath(await send({ fileName })), fileName).toBe('body.fileName');
    }
    expect(errorPath(await send({ size: 25 * MB + 1 }))).toBe('body.size');
    expect(errorPath(await send({ size: 0 }))).toBe('body.size');
    expect(errorPath(await send({ title: ' ' }))).toBe('body.title');
    const { caseId, clientId } = await addCase(owner);
    expect(errorPath(await send({ caseId, clientId }))).toBe('body.clientId');
    const { id } = await start(owner, { fileName: 'C:\\files\\../a\u0000b.pdf', title: 'Path' });
    expect(await ownerDb.document.findUnique({ where: { id }, select: { fileName: true } })).toEqual({ fileName: 'ab.pdf' });
  });
});

describe('space', () => {
  it('counts files and uploads in progress, also when two people upload together', async () => {
    const firm = (await signUp()).browser;
    await limitStorage(firm, 3);
    const used = async () =>
      (await firm.send('get', '/subscription')).body.data.features.find((item: { key: string }) => item.key === 'STORAGE_MB').used;
    expect(await used()).toBe(0);
    const tries = await Promise.all(
      ['a', 'b', 'c', 'd', 'e'].map((name) => firm.send('post', '/documents', input({ fileName: `${name}.pdf`, size: MB }))),
    );
    expect(tries.map((res) => res.status).sort()).toEqual([201, 201, 201, 409, 409]);
    expect(code(tries.find((res) => res.status === 409)!)).toBe('STORAGE_FULL');
    expect(await used()).toBe(3);

    // Trying the same file again takes the place of the earlier try. Unfinished uploads expire.
    const again = tries.find((res) => res.status === 201)!;
    const { fileName } = (await ownerDb.document.findUnique({ where: { id: again.body.data.id } }))!;
    expect((await firm.send('post', '/documents', input({ fileName, size: MB }))).status).toBe(201);
    expect(await used()).toBe(3);
    await ownerDb.document.updateMany({
      where: { firmId: await firmIdOf(firm), status: 'UPLOADING' },
      data: { createdAt: new Date(Date.now() - 61 * 60 * 1000) },
    });
    await add(firm);
    expect(await used()).toBe(1);
  });

  it('shows the Super Admin the total only', async () => {
    const firm = (await signUp()).browser;
    await add(firm, { title: 'Secret title' });
    const admin = (await signInAdmin()).browser;
    const res = await admin.send('get', `/admin/firms/${await firmIdOf(firm)}`);
    const storage = res.body.data.entitlements.features.find((item: { key: string }) => item.key === 'STORAGE_MB');
    expect(storage.used).toBe(1);
    expect(res.text).not.toContain('Secret title');
  });
});

describe('finding and changing', () => {
  it('searches, filters, and finds a client’s documents through the case', async () => {
    const firm = (await signUp()).browser;
    const { caseId, clientId } = await addCase(firm);
    const inCase = await add(firm, { caseId, title: 'জবাবের কপি', category: 'PLEADING' });
    const ofClient = await add(firm, { clientId, title: 'NID', category: 'IDENTITY', fileName: 'nid_card.pdf' });
    const general = await add(firm, { title: 'Chamber form', category: 'OTHER' });
    const find = async (query: string) => ids(await firm.send('get', `/documents?${query}`));
    expect(await find('')).toEqual([general, ofClient, inCase]);
    expect(await find(`clientId=${clientId}`)).toEqual([ofClient, inCase]);
    expect(await find(`search=${encodeURIComponent('জবাব')}`)).toEqual([inCase]);
    expect(await find('search=NID_CARD')).toEqual([ofClient]);
    expect(await find('category=OTHER')).toEqual([general]);
    expect(await find(`search=nid&clientId=${randomUUID()}`)).toEqual([]);
  });

  it('changes details, archives and restores', async () => {
    const id = await add(owner);
    const clientId = await addClient(owner);
    const change = { title: 'New title', category: 'DEED', clientId };
    expect((await owner.send('put', `/documents/${id}`, change)).status).toBe(204);
    const find = async (query: string) => ids(await owner.send('get', `/documents?clientId=${clientId}${query}`));
    expect(await find('')).toEqual([id]);
    await owner.send('post', `/documents/${id}/archive`);
    expect((await owner.send('post', `/documents/${id}/archive`)).status).toBe(204);
    expect(await find('')).toEqual([]);
    expect(await find('&archived=true')).toEqual([id]);
    expect((await owner.send('get', `/documents/${id}/file`)).status).toBe(302);
    await owner.send('post', `/documents/${id}/restore`);
    expect(await find('')).toEqual([id]);
    const actions = (await owner.send('get', '/activity')).body.data
      .filter((item: { entityId: string }) => item.entityId === id)
      .map((item: { action: string }) => item.action);
    expect(actions).toEqual(['document.restored', 'document.archived', 'document.updated', 'document.uploaded']);
    await owner.send('post', `/clients/${clientId}/archive`);
    expect(code(await owner.send('post', '/documents', input({ clientId })))).toBe('CLIENT_ARCHIVED');
  });
});

describe('who can open documents', () => {
  it('keeps the accountant out, follows the feature switch, and stays readable after the subscription ends', async () => {
    const firm = (await signUp()).browser;
    const firmId = await firmIdOf(firm);
    const id = await add(firm);
    const accountant = (await addMember(firm, 'ACCOUNTANT')).browser;
    expect((await accountant.send('get', '/documents')).status).toBe(403);
    expect((await accountant.send('get', `/documents/${id}/file`)).status).toBe(403);
    const clerk = (await addMember(firm, 'CLERK')).browser;
    expect((await clerk.send('get', `/documents/${id}/file`)).status).toBe(302);

    const past = new Date(Date.now() - 1000);
    const unfinished = await start(firm, { fileName: 'late.pdf' });
    await ownerDb.subscription.update({ where: { firmId }, data: { startsAt: new Date(0), periodEnd: past, graceEndsAt: past } });
    expect((await firm.send('get', `/documents/${id}/file`)).status).toBe(302);
    expect(code(await firm.send('post', '/documents', input()))).toBe('SUBSCRIPTION_EXPIRED');
    expect(code(await finish(firm, unfinished.id))).toBe('SUBSCRIPTION_EXPIRED');

    const admin = (await signInAdmin()).browser;
    await admin.send('put', `/admin/firms/${firmId}/features/DOCUMENTS`, { enabled: false, reason: 'test' });
    expect(code(await firm.send('get', `/documents/${id}/file`))).toBe('FEATURE_LOCKED');
  });

  it('gives another firm nothing', async () => {
    const { caseId, clientId } = await addCase(owner);
    const id = await add(owner, { caseId });
    const waiting = await start(owner, { fileName: 'waiting.pdf' });
    const stranger = (await signUp()).browser;
    const own = await add(stranger);
    const details = { title: 'Stolen', category: 'OTHER' };
    for (const [method, path, body] of [
      ['get', `/documents/${id}/file`, undefined],
      ['put', `/documents/${id}`, details],
      ['post', `/documents/${id}/archive`, undefined],
      ['post', `/documents/${id}/restore`, undefined],
      ['post', `/documents/${waiting.id}/finish`, undefined],
      ['post', '/documents', input({ caseId })],
      ['post', '/documents', input({ clientId })],
      ['put', `/documents/${own}`, { ...details, caseId }],
      ['put', `/documents/${own}`, { ...details, clientId }],
    ] as const) {
      expect((await stranger.send(method, path, body)).status, `${method} ${path}`).toBe(404);
      expect((await new Browser().send(method, path, body)).status, `signed out: ${method} ${path}`).toBe(401);
    }
    expect((await new Browser().send('get', '/documents')).status).toBe(401);
    expect(ids(await stranger.send('get', '/documents'))).toEqual([own]);
    expect(ids(await stranger.send('get', `/documents?caseId=${caseId}`))).toEqual([]);

    const [firmId, strangerId] = [await firmIdOf(owner), await firmIdOf(stranger)];
    const bytes = (tx: Parameters<Parameters<typeof withFirm>[1]>[0], target: string) =>
      tx.$queryRaw<{ bytes: bigint }[]>`SELECT firm_storage_bytes(${target}::uuid) AS bytes`;
    const seen = await withFirm(strangerId, async (tx) => ({
      rows: await tx.document.count({ where: { firmId } }),
      theirs: await bytes(tx, firmId),
      ours: await bytes(tx, strangerId),
    }));
    expect(seen).toEqual({ rows: 0, theirs: [{ bytes: 0n }], ours: [{ bytes: BigInt(PDF.length) }] });
    const remove = withFirm(firmId, (tx) => tx.document.deleteMany({ where: { id } }));
    await expect(remove).rejects.toThrow(/permission denied/i);
  });
});
