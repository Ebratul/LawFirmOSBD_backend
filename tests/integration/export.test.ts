import { beforeAll, describe, expect, it } from 'vitest';
import { removeFile } from '../../src/utils/storage.js';
import { fullChamber } from '../full-chamber.js';
import { addDocument, addMember, Browser, ownerDb, PASSWORD, signUp } from '../helpers.js';
import { unzip } from '../unzip.js';

type Chamber = Awaited<ReturnType<typeof fullChamber>>;
let chamber: Chamber;
beforeAll(async () => {
  chamber = await fullChamber('Export Chamber');
});

const start = (browser: Browser, password = PASSWORD) => browser.send('post', '/firm/export', { password });
const code = (body: Buffer) => JSON.parse(body.toString()).error.code;

/** Sheet name to its rows of plain text. */
async function readBook(file: Buffer): Promise<Map<string, string[][]>> {
  const parts = await unzip(file);
  const names = [...parts.get('xl/workbook.xml')!.toString().matchAll(/<sheet name="([^"]+)"/g)].map(([, name]) => name!);
  return new Map(
    names.map((name, index) => {
      const xml = parts.get(`xl/worksheets/sheet${index + 1}.xml`)!.toString();
      const rows = [...xml.matchAll(/<row>(.*?)<\/row>/gs)].map(([, row]) =>
        [...row!.matchAll(/<c\/>|<c[^>]*>(?:<v>|<is><t[^>]*>)(.*?)<\/(?:v|t)>/gs)].map(([, text]) => text ?? ''),
      );
      return [name, rows];
    }),
  );
}

describe('a copy of the whole chamber', () => {
  it('needs the password, and then works for this login only', async () => {
    const { owner } = chamber;
    expect((await start(owner, 'wrong password')).body.error.code).toBe('WRONG_PASSWORD');
    const refused = await owner.download('/firm/export/records');
    expect([refused.status, code(refused.body)]).toEqual([403, 'EXPORT_PASS_NEEDED']);

    const res = await start(owner);
    expect(res.body.data).toEqual({ documents: [{ part: 1, files: 2, bytes: expect.any(Number) }] });
    expect(res.headers['set-cookie']?.[0]).toMatch(/HttpOnly.*SameSite=Strict/);
    expect((await owner.download('/firm/export/records')).status).toBe(200);

    const { browser: stranger } = await signUp('Stranger Chamber');
    stranger.exportPass = owner.exportPass;
    expect((await stranger.download('/firm/export/records')).status).toBe(403);
    const forged = new Browser();
    Object.assign(forged, { cookie: owner.cookie, exportPass: `lfos_export=${Date.now() + 1e9}.${owner.exportPass!.split('.')[1]}` });
    expect((await forged.download('/firm/export/records')).status).toBe(403);
  });

  it('is only for the owner', async () => {
    const { browser: lawyer } = await addMember(chamber.owner, 'LAWYER');
    expect((await start(lawyer)).status).toBe(403);
    expect((await chamber.clerk.browser.send('get', '/firm/export/records')).status).toBe(403);
  });

  it('holds every record as text that Excel neither runs nor changes', async () => {
    await start(chamber.owner);
    const file = await chamber.owner.download('/firm/export/records');
    expect(file.headers.get('content-disposition')).toMatch(/^attachment; filename="LawFirmOSBD-\d{4}-\d\d-\d\d\.xlsx"$/);
    const book = await readBook(file.body);
    expect([...book].filter(([, rows]) => rows.length < 2).map(([name]) => name)).toEqual([]);
    const cases = book.get('মামলা')!;
    expect(cases[1]).toContain('=HYPERLINK(&quot;http://evil&quot;)');
    expect(cases.every((row) => row.length === cases[0]!.length)).toBe(true);
    expect(book.get('মক্কেল')!.flat()).toEqual(expect.arrayContaining(['করিম / &lt;ভাই&gt; &amp; সন্স', '01712345678']));
    expect(book.get('ফি')![1]).toContain('10000.5');
    expect(book.get('জমা ও রসিদ')!.map((row) => row[7])).toEqual(['টাকা', '4000', '-4000']);
    expect(book.get('SMS')![1]!.join(' ')).toContain('Please come');
    expect(book.get('কার্যক্রম')!.flat()).toContain('firm.exported');
  });

  it('never holds another chamber, a password or a token', async () => {
    const { browser } = await signUp('Quiet Chamber');
    await start(browser);
    const text = [...(await readBook((await browser.download('/firm/export/records')).body)).values()].flat(2).join(' ');
    expect(text).toContain('Quiet Chamber');
    for (const foreign of ['Export Chamber', 'করিম', 'Please come', '$argon2']) expect(text).not.toContain(foreign);
    expect((await browser.download('/firm/export/documents/1')).status).toBe(404);
  });

  it('holds the files in folders, and the Excel file tells where each one is', async () => {
    const { owner } = chamber;
    await start(owner);
    const zip = await owner.download('/firm/export/documents/1');
    expect(zip.headers.get('content-type')).toBe('application/zip');
    const files = await unzip(zip.body);
    expect([...files].map(([path, content]) => [path, content.toString().split('\n')[1]])).toEqual([
      ['1 Test Client/মামলা 1 12-2024/1 আদেশ (১).pdf', 'the order'],
      ['2 করিম - -ভাই- & সন্স/2 order.pdf', 'the deed'],
    ]);
    const listed = (await readBook((await owner.download('/firm/export/records')).body)).get('ডকুমেন্ট')!.slice(1).map((row) => row[7]);
    expect(listed).toEqual([...files.keys()].map((path) => path.replace('&', '&amp;')));
    expect((await owner.download('/firm/export/documents/2')).status).toBe(404);
  });

  it('still works after the subscription ended', async () => {
    const { browser, phone } = await signUp('Leaving Chamber');
    const past = new Date(Date.now() - 1000);
    await ownerDb.subscription.updateMany({
      where: { firm: { members: { some: { user: { phone } } } } },
      data: { startsAt: new Date(0), periodEnd: past, graceEndsAt: past },
    });
    expect((await start(browser)).status).toBe(200);
    expect((await browser.download('/firm/export/records')).status).toBe(200);
  });

  it('names a file that is missing instead of hiding it', async () => {
    const { browser } = await signUp('Unlucky Chamber');
    const { firm } = (await browser.send('get', '/auth/me')).body.data;
    const lost = await addDocument(browser, { fileName: 'lost.pdf' });
    await addDocument(browser, { fileName: 'kept.pdf' });
    await removeFile(`firms/${firm.id}/${lost}`);
    await start(browser);
    const files = await unzip((await browser.download('/firm/export/documents/1')).body);
    expect([...files.keys()]).toEqual(['চেম্বার/2 kept.pdf', 'পাওয়া যায়নি.txt']);
    expect(files.get('পাওয়া যায়নি.txt')!.toString()).toContain('1 lost.pdf');
  });
});
