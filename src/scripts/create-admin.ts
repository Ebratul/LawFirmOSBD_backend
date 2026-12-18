/**
 * Creates a Super Admin, or sets a new password for one. Run: npm run admin:create
 * Uses the owner database role, because the API itself is not allowed to create admins.
 */
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { PrismaPg } from '@prisma/adapter-pg';
import { z } from 'zod';
import { PrismaClient } from '../generated/prisma/client.js';
import { nameSchema } from '../modules/user/user.validation.js';
import { hashPassword } from '../utils/crypto.js';
import { phoneSchema } from '../utils/phone.js';

let hidden = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!hidden) process.stdout.write(chunk);
    done();
  },
});
const prompt = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
const lines = prompt[Symbol.asyncIterator]();

async function ask(label: string, secret = false): Promise<string> {
  process.stdout.write(label);
  hidden = secret;
  const { value } = await lines.next();
  hidden = false;
  if (secret) process.stdout.write('\n');
  return value ?? '';
}

const connectionString = process.env.DATABASE_OWNER_URL;
if (!connectionString) throw new Error('DATABASE_OWNER_URL is not set');

const input = z
  .object({ name: nameSchema, phone: phoneSchema, password: z.string().min(14).max(128) })
  .safeParse({
    name: await ask('Name: '),
    phone: await ask('Mobile number: '),
    password: await ask('Password (14 characters or more, hidden while typing): ', true),
  });
prompt.close();

if (!input.success) {
  console.error(z.prettifyError(input.error));
  process.exitCode = 1;
} else {
  const { name, phone, password } = input.data;
  const owner = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  const passwordHash = await hashPassword(password);
  const admin = await owner.admin.upsert({
    where: { phone },
    create: { name, phone, passwordHash },
    update: { name, passwordHash, isActive: true },
  });
  await owner.adminSession.updateMany({
    where: { adminId: admin.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await owner.$disconnect();
  console.log(`Super Admin ready: ${name}, ${phone}`);
}
