import { z } from 'zod';
import { phoneSchema, toLatinDigits } from '../../utils/phone.js';
import { firmNameSchema } from '../firm/firm.validation.js';
import { nameSchema, passwordSchema } from '../user/user.validation.js';

export const codeSchema = z
  .string()
  .max(20)
  .transform((value) => toLatinDigits(value).trim())
  .pipe(z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'));

export const requestOtpBody = z.strictObject({ phone: phoneSchema });

export const signupBody = z.strictObject({
  phone: phoneSchema,
  code: codeSchema,
  name: nameSchema,
  firmName: firmNameSchema,
  password: passwordSchema,
});

const currentPassword = z.string().min(1).max(128);
export const loginBody = z.strictObject({ phone: phoneSchema, password: currentPassword, code: codeSchema.optional() });
export const twoStepBody = z.strictObject({ enabled: z.boolean(), password: currentPassword });
export const sessionParams = z.object({ sessionId: z.uuid() });

export const resetPasswordBody = z.strictObject({
  phone: phoneSchema,
  code: codeSchema,
  password: passwordSchema,
});

export const switchFirmBody = z.strictObject({ firmId: z.uuid() });

export type RequestOtpInput = z.infer<typeof requestOtpBody>;
export type SignupInput = z.infer<typeof signupBody>;
export type TwoStepInput = z.infer<typeof twoStepBody>;
export type SessionParams = z.infer<typeof sessionParams>;
export type LoginInput = z.infer<typeof loginBody>;
export type ResetPasswordInput = z.infer<typeof resetPasswordBody>;
export type SwitchFirmInput = z.infer<typeof switchFirmBody>;
