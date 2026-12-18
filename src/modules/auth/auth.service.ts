import { db, withSystem } from '../../config/database.js';
import { env } from '../../config/env.js';
import { permissionsFor } from '../../config/permissions.js';
import { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/app-error.js';
import { hashPassword, verifyPassword } from '../../utils/crypto.js';
import type { AuthContext } from '../../utils/request-context.js';
import { sendSms } from '../../utils/sms.js';
import { recordActivity } from '../activity/activity.service.js';
import { loadEntitlements } from '../entitlement/entitlement.service.js';
import { startTrial } from '../subscription/subscription.service.js';
import type { LoginInput, ResetPasswordInput, SignupInput } from './auth.validation.js';
import { consumeOtp, createOtp } from './otp.service.js';
import { createSession, revokeUserSessions } from './session.service.js';

const otpText = (code: string): string =>
  `LawFirmOSBD কোড: ${code}। ৫ মিনিটের মধ্যে ব্যবহার করুন। কোডটি কাউকে জানাবেন না।`;

const phoneExists = async (phone: string): Promise<boolean> =>
  (await db.user.count({ where: { phone } })) > 0;

/** The reply is the same for new and existing numbers. Only the phone's owner learns which it is. */
export async function requestSignupOtp(phone: string): Promise<void> {
  const exists = await phoneExists(phone);
  const code = await createOtp(phone, 'SIGNUP');
  sendSms(
    phone,
    exists
      ? `LawFirmOSBD: এই নম্বরে আগে থেকেই অ্যাকাউন্ট আছে। লগইন করুন: ${env.APP_URL}/login`
      : otpText(code),
  );
}

export async function requestPasswordOtp(phone: string): Promise<void> {
  const exists = await phoneExists(phone);
  const code = await createOtp(phone, 'PASSWORD_RESET');
  if (exists) sendSms(phone, otpText(code));
}

export async function signup(input: SignupInput, userAgent: string | undefined): Promise<string> {
  await consumeOtp(input.phone, 'SIGNUP', input.code);
  const passwordHash = await hashPassword(input.password);

  try {
    return await withSystem(async (tx) => {
      const user = await tx.user.create({ data: { name: input.name, phone: input.phone, passwordHash } });
      const firm = await tx.firm.create({ data: { name: input.firmName } });
      await tx.firmMember.create({ data: { firmId: firm.id, userId: user.id, role: 'OWNER' } });
      await startTrial(tx, firm.id);
      await recordActivity(tx, {
        firmId: firm.id,
        actorId: user.id,
        action: 'firm.created',
        entityType: 'firm',
        entityId: firm.id,
      });
      return createSession(tx, { userId: user.id, firmId: firm.id, userAgent });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(409, 'ACCOUNT_EXISTS', 'This phone number already has an account');
    }
    throw error;
  }
}

export async function login(input: LoginInput, userAgent: string | undefined): Promise<string> {
  const user = await db.user.findUnique({
    where: { phone: input.phone },
    select: { id: true, passwordHash: true },
  });
  if (!(await verifyPassword(user?.passwordHash, input.password)) || !user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'The phone number or password is wrong');
  }

  return withSystem(async (tx) => {
    const memberships = await tx.firmMember.findMany({
      where: { userId: user.id, status: 'ACTIVE', firm: { status: 'ACTIVE' } },
      select: { firmId: true },
      orderBy: { createdAt: 'asc' },
    });
    const firmIds = memberships.map((membership) => membership.firmId);
    const lastSession = await tx.session.findFirst({
      where: { userId: user.id, firmId: { in: firmIds } },
      select: { firmId: true },
      orderBy: { createdAt: 'desc' },
    });
    const firmId = lastSession?.firmId ?? firmIds[0];
    if (!firmId) throw new AppError(403, 'NO_ACTIVE_FIRM', 'You do not belong to an active firm');
    return createSession(tx, { userId: user.id, firmId, userAgent });
  });
}

/** Signs the person out everywhere, in case someone else knew the old password. */
export async function resetPassword(input: ResetPasswordInput): Promise<void> {
  await consumeOtp(input.phone, 'PASSWORD_RESET', input.code);
  const passwordHash = await hashPassword(input.password);
  await db.$transaction(async (tx) => {
    const user = await tx.user.update({ where: { phone: input.phone }, data: { passwordHash } });
    await revokeUserSessions(tx, user.id);
  });
}

export function getMe(auth: AuthContext) {
  return withSystem(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: { id: true, name: true, phone: true },
    });
    const memberships = await tx.firmMember.findMany({
      where: { userId: auth.userId, status: 'ACTIVE', firm: { status: 'ACTIVE' } },
      select: { role: true, firm: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const { status, periodEnd, graceEndsAt, features } = await loadEntitlements(tx, auth.firmId);
    const firms = memberships.map(({ role, firm }) => ({ ...firm, role }));
    return {
      user,
      firm: firms.find((firm) => firm.id === auth.firmId),
      role: auth.role,
      permissions: permissionsFor(auth.role),
      firms,
      subscription: { status, periodEnd, graceEndsAt },
      features: features.filter((feature) => feature.enabled).map((feature) => feature.key),
    };
  });
}

export async function switchFirm(auth: AuthContext, firmId: string): Promise<void> {
  await withSystem(async (tx) => {
    const member = await tx.firmMember.findFirst({
      where: { firmId, userId: auth.userId, status: 'ACTIVE', firm: { status: 'ACTIVE' } },
      select: { id: true },
    });
    if (!member) throw new AppError(404, 'FIRM_NOT_FOUND', 'Firm not found');
    await tx.session.update({ where: { id: auth.sessionId }, data: { firmId } });
  });
}
