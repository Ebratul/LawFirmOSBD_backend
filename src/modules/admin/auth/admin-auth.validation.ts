import { z } from 'zod';
import { codeSchema } from '../../auth/auth.validation.js';
import { phoneSchema } from '../../../utils/phone.js';

const password = z.string().min(1).max(128);

export const adminCodeBody = z.strictObject({ phone: phoneSchema, password });
export const adminLoginBody = z.strictObject({ phone: phoneSchema, password, code: codeSchema });

export type AdminCodeInput = z.infer<typeof adminCodeBody>;
export type AdminLoginInput = z.infer<typeof adminLoginBody>;
