import { db } from '../../config/database.js';
import type { OtpPurpose } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/app-error.js';
import { hashOtp, newOtp, safeEqual } from '../../utils/crypto.js';

const EXPIRY_MS = 5 * 60_000;
const RESEND_MS = 60_000;
const MAX_PER_HOUR = 5;
const MAX_ATTEMPTS = 5;

/**
 * Codes that anyone can request share one limit. The login codes need the password first and have their own,
 * so a stranger who keeps requesting codes for a number cannot stop its owner from signing in.
 */
const PUBLIC: OtpPurpose[] = ['SIGNUP', 'PASSWORD_RESET'];

/** Creates a code. The limits apply whether or not the phone has an account. */
export async function createOtp(phone: string, purpose: OtpPurpose): Promise<string> {
  const now = Date.now();
  const recent = await db.otpCode.findMany({
    where: { phone, purpose: { in: PUBLIC.includes(purpose) ? PUBLIC : [purpose] }, createdAt: { gt: new Date(now - 60 * 60_000) } },
    select: { createdAt: true, consumedAt: true },
    orderBy: { createdAt: 'desc' },
  });
  const last = recent[0];
  // The wait is for a code that may still be on its way. One that was used has arrived.
  const onItsWay = last && !last.consumedAt && now - last.createdAt.getTime() < RESEND_MS;
  if (recent.length >= MAX_PER_HOUR || onItsWay) {
    throw new AppError(429, 'OTP_COOLDOWN', 'Please wait before requesting another code');
  }

  const code = newOtp();
  await db.otpCode.create({
    data: { phone, purpose, codeHash: hashOtp(phone, code), expiresAt: new Date(now + EXPIRY_MS) },
  });
  return code;
}

/** Whether a code that was sent earlier can still be used. */
export async function hasUsableOtp(phone: string, purpose: OtpPurpose): Promise<boolean> {
  const otp = await db.otpCode.findFirst({ where: { phone, purpose }, orderBy: { createdAt: 'desc' } });
  return !!otp && !otp.consumedAt && otp.expiresAt > new Date() && otp.attempts < MAX_ATTEMPTS;
}

/** Uses up the newest code, or throws. Every try is counted before comparing, so parallel guesses cannot pass the limit. */
export async function consumeOtp(phone: string, purpose: OtpPurpose, code: string): Promise<void> {
  const invalid = new AppError(400, 'INVALID_OTP', 'The code is wrong or has expired');
  const otp = await db.otpCode.findFirst({ where: { phone, purpose }, orderBy: { createdAt: 'desc' } });
  if (!otp) throw invalid;

  const usable = { id: otp.id, consumedAt: null, expiresAt: { gt: new Date() } };
  const counted = await db.otpCode.updateMany({
    where: { ...usable, attempts: { lt: MAX_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  });
  if (counted.count === 0 || !safeEqual(otp.codeHash, hashOtp(phone, code))) throw invalid;

  const consumed = await db.otpCode.updateMany({ where: usable, data: { consumedAt: new Date() } });
  if (consumed.count === 0) throw invalid;
}
