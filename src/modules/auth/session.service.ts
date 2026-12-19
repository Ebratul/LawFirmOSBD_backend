import { db, withSystem, type Tx } from '../../config/database.js';
import { AppError } from '../../utils/app-error.js';
import { hashToken, newToken } from '../../utils/crypto.js';
import type { AuthContext } from '../../utils/request-context.js';
import { SESSION_DAYS, type SignedIn } from '../../utils/session-cookie.js';
import { openFirm } from '../firm/firm.access.js';
import { trustDevice } from './device.service.js';

interface NewSession {
  userId: string;
  firmId: string;
  userAgent: string | undefined;
  /** A known device, or `new` when the person has just proved that they own the phone. */
  device: string | 'new' | undefined;
}

export async function createSession(tx: Tx, { userId, firmId, userAgent, device }: NewSession): Promise<SignedIn> {
  const token = newToken();
  const added = device === 'new' ? await trustDevice(tx, userId) : undefined;
  await tx.session.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      firmId,
      userAgent: userAgent?.slice(0, 255) ?? null,
      deviceId: added?.id ?? device ?? null,
      expiresAt: new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000),
    },
  });
  return { userId, token, ...(added && { deviceToken: added.token }) };
}

const SEEN_EVERY_MS = 10 * 60_000;

const live = () => ({ revokedAt: null, expiresAt: { gt: new Date() } });

export function findSession(token: string): Promise<AuthContext | undefined> {
  return withSystem(async (tx) => {
    const session = await tx.session.findFirst({
      where: { tokenHash: hashToken(token), ...live(), firm: openFirm() },
      select: { id: true, userId: true, firmId: true, seenAt: true },
    });
    if (!session) return undefined;
    const member = await tx.firmMember.findFirst({
      where: { firmId: session.firmId, userId: session.userId, status: 'ACTIVE' },
      select: { role: true },
    });
    if (!member) return undefined;
    const before = new Date(Date.now() - SEEN_EVERY_MS);
    if (session.seenAt < before) {
      await tx.session.updateMany({ where: { id: session.id, seenAt: { lt: before } }, data: { seenAt: new Date() } });
    }
    return { sessionId: session.id, userId: session.userId, firmId: session.firmId, role: member.role };
  });
}

/** Where this person is signed in, in every firm. */
export async function listSessions({ userId, sessionId }: AuthContext) {
  const sessions = await db.session.findMany({
    where: { userId, ...live() },
    select: { id: true, userAgent: true, seenAt: true, createdAt: true },
    orderBy: [{ seenAt: 'desc' }, { id: 'desc' }],
    take: 50,
  });
  return sessions.map((session) => ({ ...session, current: session.id === sessionId }));
}

/** Signs the browser out and forgets it, so the next login there needs a code again. */
export async function endSession({ userId }: AuthContext, sessionId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const session = await tx.session.findFirst({ where: { id: sessionId, userId, ...live() }, select: { deviceId: true } });
    if (!session) throw new AppError(404, 'SESSION_NOT_FOUND', 'This device is already signed out');
    await tx.session.updateMany({ where: { id: sessionId, userId }, data: { revokedAt: new Date() } });
    if (session.deviceId) await tx.trustedDevice.deleteMany({ where: { id: session.deviceId, userId } });
  });
}

/** Every browser but this one, also those that are signed out but still known. */
export async function endOtherSessions({ userId, sessionId }: AuthContext): Promise<void> {
  await db.$transaction(async (tx) => {
    const current = await tx.session.findUniqueOrThrow({ where: { id: sessionId }, select: { deviceId: true } });
    await tx.session.updateMany({ where: { userId, id: { not: sessionId }, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.trustedDevice.deleteMany({ where: { userId, ...(current.deviceId && { id: { not: current.deviceId } }) } });
  });
}

export async function revokeSession(sessionId: string): Promise<void> {
  await db.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function revokeUserSessions(tx: Tx, userId: string, firmId?: string): Promise<void> {
  await tx.session.updateMany({
    where: { userId, revokedAt: null, ...(firmId && { firmId }) },
    data: { revokedAt: new Date() },
  });
}
