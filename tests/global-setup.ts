import { execFileSync } from 'node:child_process';

export const OWNER_URL = 'postgresql://lawfirmos_owner:dev_owner_password@127.0.0.1:5446/lawfirmos_test';

export const TEST_STORAGE = {
  STORAGE_ENDPOINT: 'http://127.0.0.1:5447',
  STORAGE_BUCKET: 'lawfirmosbd-test',
  STORAGE_ACCESS_KEY_ID: 'dev_storage_key',
  STORAGE_SECRET_ACCESS_KEY: 'dev_storage_secret',
};

/** Applies migrations to the test database and creates the test bucket. Start it first with `npm run db:up`. */
export default async function setup(): Promise<void> {
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_OWNER_URL: OWNER_URL },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  Object.assign(process.env, TEST_STORAGE, { DATABASE_URL: OWNER_URL, APP_SECRET: 'x'.repeat(32) });
  const { prepareBucket } = await import('../src/utils/storage.js');
  await prepareBucket();
}
