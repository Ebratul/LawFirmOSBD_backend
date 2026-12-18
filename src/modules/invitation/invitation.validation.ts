import { z } from 'zod';
import { MemberRole } from '../../generated/prisma/client.js';
import { phoneSchema } from '../../utils/phone.js';
import { nameSchema, passwordSchema } from '../user/user.validation.js';

const tokenSchema = z.string().regex(/^[\w-]{43}$/);

export const createInvitationBody = z.strictObject({ phone: phoneSchema, role: z.enum(MemberRole) });
export const invitationParams = z.object({ invitationId: z.uuid() });
export const lookupInvitationBody = z.strictObject({ token: tokenSchema });
export const acceptInvitationBody = z.union([
  z.strictObject({ token: tokenSchema, name: nameSchema, password: passwordSchema }),
  /** Someone who already has an account confirms it with their password. */
  z.strictObject({ token: tokenSchema, password: z.string().min(1).max(128) }),
]);

export type CreateInvitationInput = z.infer<typeof createInvitationBody>;
export type InvitationParams = z.infer<typeof invitationParams>;
export type LookupInvitationInput = z.infer<typeof lookupInvitationBody>;
export type AcceptInvitationInput = z.infer<typeof acceptInvitationBody>;
