import { db, withSystem, type Tx } from '../../config/database.js';
import { env } from '../../config/env.js';
import { permissionsFor } from '../../config/permissions.js';
import { Prisma, type MemberRole } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/app-error.js';
import { hashPassword, verifyPassword } from '../../utils/crypto.js';
import type { AuthContext } from '../../utils/request-context.js';
import type { SignedIn } from '../../utils/session-cookie.js';
import { sendSms } from '../../utils/sms.js';
import { recordActivity } from '../activity/activity.service.js';
import { openFirm } from '../firm/firm.access.js';
import { loadEntitlements } from '../entitlement/entitlement.service.js';
import { startTrial } from '../subscription/subscription.service.js';
import type { LoginInput, ResetPasswordInput, SignupInput, TwoStepInput } from './auth.validation.js';
import { findDevice, trustDevice, type Browser } from './device.service.js';
import { consumeOtp, createOtp, hasUsableOtp } from './otp.service.js';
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

export async function signup(input: SignupInput, { userAgent }: Browser): Promise<SignedIn> {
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
      return createSession(tx, { userId: user.id, firmId: firm.id, userAgent, device: 'new' });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(409, 'ACCOUNT_EXISTS', 'This phone number already has an account');
    }
    throw error;
  }
}

/** Owners can see everything in the chamber and manage the team, so a password alone is never enough for them. */
const mustUseTwoSteps = (memberships: { role: MemberRole }[]): boolean => memberships.some(({ role }) => role === 'OWNER');

/** Where the person can work. Disabled members and suspended firms are left out. */
const findMemberships = (tx: Tx, userId: string) =>
  tx.firmMember.findMany({
    where: { userId, status: 'ACTIVE', firm: openFirm() },
    select: { role: true, firm: { select: { id: true, name: true, deletionDueAt: true } } },
    orderBy: { createdAt: 'asc' },
  });

/** Asking again within a minute sends nothing, because the first code still works. */
async function sendLoginCode(phone: string): Promise<void> {
  try {
    const code = await createOtp(phone, 'LOGIN');
    sendSms(phone, `LawFirmOSBD লগইন কোড: ${code}। কাউকে জানাবেন না। আপনি লগইন না করলে এখনই পাসওয়ার্ড বদলান।`);
  } catch (error) {
    if (!(error instanceof AppError) || !(await hasUsableOtp(phone, 'LOGIN'))) throw error;
  }
}

/** For the login limit, before the password is checked. */
export async function knownDevice(phone: string, browser: Browser): Promise<string | undefined> {
  const user = await db.user.findUnique({ where: { phone }, select: { id: true } });
  return user ? findDevice(user.id, browser) : undefined;
}

/** Undefined when the password is right but a code is needed first. That code has then been sent. */
export async function login({ phone, password, code }: LoginInput, browser: Browser): Promise<SignedIn | undefined> {
  const user = await db.user.findUnique({ where: { phone }, select: { id: true, passwordHash: true, twoStep: true } });
  if (!(await verifyPassword(user?.passwordHash, password)) || !user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'The phone number or password is wrong');
  }
  const memberships = await withSystem((tx) => findMemberships(tx, user.id));
  const firmIds = memberships.map(({ firm }) => firm.id);
  if (!firmIds[0]) throw new AppError(403, 'NO_ACTIVE_FIRM', 'You do not belong to an active firm');

  let device: string | undefined = await findDevice(user.id, browser);
  if (!device && (user.twoStep || mustUseTwoSteps(memberships))) {
    if (!code) {
      await sendLoginCode(phone);
      return undefined;
    }
    await consumeOtp(phone, 'LOGIN', code);
    device = 'new';
  }

  return withSystem(async (tx) => {
    const lastSession = await tx.session.findFirst({
      where: { userId: user.id, firmId: { in: firmIds } },
      select: { firmId: true },
      orderBy: { createdAt: 'desc' },
    });
    const firmId = lastSession?.firmId ?? firmIds[0]!;
    return createSession(tx, { userId: user.id, firmId, userAgent: browser.userAgent, device });
  });
}

/** For a step that a browser left open must not allow by itself. */
export async function checkPassword(userId: string, password: string): Promise<void> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true } });
  if (!(await verifyPassword(user.passwordHash, password))) {
    throw new AppError(400, 'WRONG_PASSWORD', 'The password is wrong');
  }
}

/** Turning it on or off needs the password, so a browser left open cannot weaken the account. */
export async function setTwoStep({ userId }: AuthContext, { enabled, password }: TwoStepInput): Promise<void> {
  await checkPassword(userId, password);
  if (!enabled && mustUseTwoSteps(await withSystem((tx) => findMemberships(tx, userId)))) {
    throw new AppError(409, 'TWO_STEP_REQUIRED', 'The owner of a firm always needs a code on a new device');
  }
  await db.user.update({ where: { id: userId }, data: { twoStep: enabled } });
}

/** Signs the person out everywhere, in case someone else knew the old password. Only this browser stays known. */
export async function resetPassword(input: ResetPasswordInput): Promise<{ userId: string; deviceToken: string }> {
  await consumeOtp(input.phone, 'PASSWORD_RESET', input.code);
  const passwordHash = await hashPassword(input.password);
  return db.$transaction(async (tx) => {
    const { id: userId } = await tx.user.update({ where: { phone: input.phone }, data: { passwordHash } });
    await revokeUserSessions(tx, userId);
    await tx.trustedDevice.deleteMany({ where: { userId } });
    return { userId, deviceToken: (await trustDevice(tx, userId)).token };
  });
}

export function getMe(auth: AuthContext) {
  return withSystem(async (tx) => {
    const { twoStep, ...user } = await tx.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: { id: true, name: true, phone: true, twoStep: true },
    });
    const memberships = await findMemberships(tx, auth.userId);
    const { status, periodEnd, graceEndsAt, features } = await loadEntitlements(tx, auth.firmId);
    const firms = memberships.map(({ role, firm: { id, name } }) => ({ id, name, role }));
    const current = memberships.find(({ firm }) => firm.id === auth.firmId);
    const required = mustUseTwoSteps(memberships);
    return {
      user,
      twoStep: { enabled: twoStep || required, required },
      firm: current?.firm,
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
      where: { firmId, userId: auth.userId, status: 'ACTIVE', firm: openFirm() },
      select: { id: true },
    });
    if (!member) throw new AppError(404, 'FIRM_NOT_FOUND', 'Firm not found');
    await tx.session.update({ where: { id: auth.sessionId }, data: { firmId } });
  });
}
