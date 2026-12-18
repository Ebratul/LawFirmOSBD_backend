import { execFileSync } from 'node:child_process';

export const OWNER_URL = 'postgresql://lawfirmos_owner:dev_owner_password@127.0.0.1:5446/lawfirmos_test';

/** Applies migrations to the test database. Start it first with `npm run db:up`. */
export default function setup(): void {
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_OWNER_URL: OWNER_URL },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}
