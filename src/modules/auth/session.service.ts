import { db, withSystem, type Tx } from '../../config/database.js';
import { hashToken, newToken } from '../../utils/crypto.js';
import type { AuthContext } from '../../utils/request-context.js';
import { SESSION_DAYS } from '../../utils/session-cookie.js';

export async function createSession(
  tx: Tx,
  input: { userId: string; firmId: string; userAgent: string | undefined },
): Promise<string> {
  const token = newToken();
  await tx.session.create({
    data: {
      tokenHash: hashToken(token),
      userId: input.userId,
      firmId: input.firmId,
      userAgent: input.userAgent?.slice(0, 255) ?? null,
      expiresAt: new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000),
    },
  });
  return token;
}

export function findSession(token: string): Promise<AuthContext | undefined> {
  return withSystem(async (tx) => {
    const session = await tx.session.findFirst({
      where: {
        tokenHash: hashToken(token),
        revokedAt: null,
        expiresAt: { gt: new Date() },
        firm: { status: 'ACTIVE' },
      },
      select: { id: true, userId: true, firmId: true },
    });
    if (!session) return undefined;
    const member = await tx.firmMember.findFirst({
      where: { firmId: session.firmId, userId: session.userId, status: 'ACTIVE' },
      select: { role: true },
    });
    if (!member) return undefined;
    return { sessionId: session.id, userId: session.userId, firmId: session.firmId, role: member.role };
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
