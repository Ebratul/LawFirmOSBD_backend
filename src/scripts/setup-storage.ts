/**
 * Prepares the file storage and checks that it protects files as the API expects. Run: npm run storage:setup
 * For Cloudflare R2, use a key with "Admin Read & Write" here, and one with "Object Read & Write" for the API.
 */
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { downloadLink, prepareBucket, removeFolder, uploadLink } from '../utils/storage.js';

await prepareBucket();

const content = 'LawFirmOSBD storage check';
const folder = `check/${randomUUID()}/`;
const file = { key: `${folder}file`, contentType: 'text/plain', fileName: 'পরীক্ষা.txt', size: content.length };
const { url, headers } = await uploadLink(file);
const put = async (body: string) => (await fetch(url, { method: 'PUT', headers, body })).status;
const download = async () => fetch(await downloadLink(file, false));

const checks: [string, boolean][] = [];
try {
  checks.push(['refuses a file of another size', (await put(`${content}!`)) === 403]);
  checks.push(['accepts the right file', (await put(content)) === 200]);
  checks.push(['refuses to replace it', (await put(content)) === 412]);
  const preflight = await fetch(url, {
    method: 'OPTIONS',
    headers: {
      origin: env.CORS_ORIGINS[0] ?? '',
      'access-control-request-method': 'PUT',
      'access-control-request-headers': Object.keys(headers).join(','),
    },
  });
  checks.push(['lets our website upload', preflight.headers.has('access-control-allow-origin')]);
  const res = await download();
  checks.push(['returns the file', (await res.text()) === content]);
  checks.push(['downloads it under its own name', /^attachment.*%E0%A6%AA/.test(res.headers.get('content-disposition') ?? '')]);
  checks.push(['hides it without a link', !(await fetch(url.split('?')[0] ?? url)).ok]);
} finally {
  const removed = await removeFolder(folder);
  checks.push(['finds a whole folder and removes it', removed === 1 && (await download()).status === 404]);
}

for (const [name, passed] of checks) console.log(passed ? 'ok  ' : 'FAIL', name);
if (checks.some(([, passed]) => !passed)) process.exitCode = 1;
