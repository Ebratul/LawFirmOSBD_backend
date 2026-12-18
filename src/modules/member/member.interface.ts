import type { MemberRole, MemberStatus } from '../../generated/prisma/client.js';

export interface MemberView {
  id: string;
  userId: string;
  name: string;
  phone: string;
  role: MemberRole;
  status: MemberStatus;
  joinedAt: Date;
}
