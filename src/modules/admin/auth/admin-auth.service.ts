import { db } from '../../../config/database.js';
import { AppError } from '../../../utils/app-error.js';
import { hashToken, newToken, verifyPassword } from '../../../utils/crypto.js';
import type { AdminContext } from '../../../utils/request-context.js';
import { ADMIN_SESSION_HOURS } from '../../../utils/session-cookie.js';
import { sendSms } from '../../../utils/sms.js';
import { consumeOtp, createOtp } from '../../auth/otp.service.js';
import { recordAudit } from '../audit/admin-audit.service.js';
import type { AdminCodeInput, AdminLoginInput } from './admin-auth.validation.js';

async function checkPassword({ phone, password }: AdminCodeInput): Promise<string> {
  const admin = await db.admin.findFirst({ where: { phone, isActive: true } });
  if (!(await verifyPassword(admin?.passwordHash, password)) || !admin) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'The phone number or password is wrong');
  }
  return admin.id;
}

/** Step one: the password. A code is sent only when it is right. */
export async function requestCode(input: AdminCodeInput): Promise<void> {
  await checkPassword(input);
  const code = await createOtp(input.phone, 'ADMIN_LOGIN');
  sendSms(input.phone, `LawFirmOSBD অ্যাডমিন কোড: ${code}। আপনি লগইন না করলে এখনই পাসওয়ার্ড বদলান।`);
}

/** Step two: the password again, with the code. */
export async function login(input: AdminLoginInput): Promise<string> {
  const adminId = await checkPassword(input);
  await consumeOtp(input.phone, 'ADMIN_LOGIN', input.code);
  const token = newToken();
  await db.$transaction(async (tx) => {
    await tx.adminSession.create({
      data: {
        adminId,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + ADMIN_SESSION_HOURS * 60 * 60_000),
      },
    });
    await recordAudit(tx, { adminId, action: 'admin.signed_in' });
  });
  return token;
}

export async function findAdminSession(token: string): Promise<AdminContext | undefined> {
  const session = await db.adminSession.findFirst({
    where: {
      tokenHash: hashToken(token),
      revokedAt: null,
      expiresAt: { gt: new Date() },
      admin: { isActive: true },
    },
    select: { id: true, adminId: true },
  });
  return session ? { sessionId: session.id, adminId: session.adminId } : undefined;
}

export const getMe = ({ adminId }: AdminContext) =>
  db.admin.findUniqueOrThrow({ where: { id: adminId }, select: { id: true, name: true, phone: true } });

export async function logout({ sessionId }: AdminContext): Promise<void> {
  await db.adminSession.update({ where: { id: sessionId }, data: { revokedAt: new Date() } });
}
