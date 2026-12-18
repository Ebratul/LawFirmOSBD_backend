import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { env } from '../config/env.js';

export const newToken = (): string => randomBytes(32).toString('base64url');

/** For high-entropy tokens only. The database never holds a usable token. */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

export const newOtp = (): string => randomInt(0, 1_000_000).toString().padStart(6, '0');

/** Keyed, because a plain hash of six digits can be reversed by trying them all. */
export const hashOtp = (phone: string, code: string): string =>
  createHmac('sha256', env.APP_SECRET).update(`${phone}:${code}`).digest('hex');

export const safeEqual = (a: string, b: string): boolean =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// The library default is Argon2id with OWASP-recommended cost.
export const hashPassword = (password: string): Promise<string> => hash(password);

const dummyHash = hash(newToken());

/** Takes the same time when the account does not exist, so timing reveals nothing. */
export async function verifyPassword(storedHash: string | undefined, password: string): Promise<boolean> {
  const matches = await verify(storedHash ?? (await dummyHash), password);
  return storedHash !== undefined && matches;
}
