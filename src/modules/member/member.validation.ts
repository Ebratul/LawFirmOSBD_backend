import { z } from 'zod';
import { MemberRole, MemberStatus } from '../../generated/prisma/client.js';

export const memberParams = z.object({ memberId: z.uuid() });

export const updateMemberBody = z
  .strictObject({ role: z.enum(MemberRole).optional(), status: z.enum(MemberStatus).optional() })
  .refine((body) => body.role !== undefined || body.status !== undefined, 'Provide a role or a status');

export type MemberParams = z.infer<typeof memberParams>;
export type UpdateMemberInput = z.infer<typeof updateMemberBody>;
