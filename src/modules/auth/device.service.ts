import { db, type Tx } from '../../config/database.js';
import { hashToken, newToken } from '../../utils/crypto.js';
import { DEVICE_DAYS, deviceCookie } from '../../utils/session-cookie.js';

/** What the browser sent along. */
export interface Browser {
  userAgent: string | undefined;
  cookies: Record<string, unknown>;
}

/** The id of this browser, if the person proved on it earlier that they own the phone. */
export async function findDevice(userId: string, { cookies }: Pick<Browser, 'cookies'>): Promise<string | undefined> {
  const token = cookies[deviceCookie(userId)];
  if (typeof token !== 'string') return undefined;
  const device = await db.trustedDevice.findFirst({
    where: { tokenHash: hashToken(token), userId, expiresAt: { gt: new Date() } },
    select: { id: true },
  });
  return device?.id;
}

/** Call only after a code or a link from an SMS was used in this browser. */
export async function trustDevice(tx: Tx, userId: string): Promise<{ id: string; token: string }> {
  const token = newToken();
  const { id } = await tx.trustedDevice.create({
    data: { userId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + DEVICE_DAYS * 24 * 60 * 60 * 1000) },
    select: { id: true },
  });
  return { id, token };
}
