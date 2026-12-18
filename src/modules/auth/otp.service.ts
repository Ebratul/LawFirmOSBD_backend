import { db } from '../../config/database.js';
import type { OtpPurpose } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/app-error.js';
import { hashOtp, newOtp, safeEqual } from '../../utils/crypto.js';

const EXPIRY_MS = 5 * 60_000;
const RESEND_MS = 60_000;
const MAX_PER_HOUR = 5;
const MAX_ATTEMPTS = 5;

/** Creates a code. The limits apply whether or not the phone has an account. */
export async function createOtp(phone: string, purpose: OtpPurpose): Promise<string> {
  const now = Date.now();
  const recent = await db.otpCode.findMany({
    where: { phone, createdAt: { gt: new Date(now - 60 * 60_000) } },
    select: { createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
  const last = recent[0];
  if (recent.length >= MAX_PER_HOUR || (last && now - last.createdAt.getTime() < RESEND_MS)) {
    throw new AppError(429, 'OTP_COOLDOWN', 'Please wait before requesting another code');
  }

  const code = newOtp();
  await db.otpCode.create({
    data: { phone, purpose, codeHash: hashOtp(phone, code), expiresAt: new Date(now + EXPIRY_MS) },
  });
  return code;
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
