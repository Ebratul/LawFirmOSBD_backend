import { lockFirm, withFirm, type Tx } from '../../config/database.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/app-error.js';
import type { AuthContext } from '../../utils/request-context.js';
import { recordActivity } from '../activity/activity.service.js';
import { revokeUserSessions } from '../auth/session.service.js';
import { assertTeamRoom } from '../entitlement/entitlement.service.js';
import type { MemberView } from './member.interface.js';
import type { UpdateMemberInput } from './member.validation.js';

const memberSelect = {
  id: true,
  userId: true,
  role: true,
  status: true,
  createdAt: true,
  user: { select: { name: true, phone: true } },
} satisfies Prisma.FirmMemberSelect;

type MemberRow = Prisma.FirmMemberGetPayload<{ select: typeof memberSelect }>;

const toView = ({ user, createdAt, ...member }: MemberRow): MemberView => ({
  ...member,
  ...user,
  joinedAt: createdAt,
});

/** Not paginated: a firm's team is small, and the team page shows all of it. */
export function listMembers(firmId: string): Promise<MemberView[]> {
  return withFirm(firmId, async (tx) => {
    const members = await tx.firmMember.findMany({
      where: { firmId },
      select: memberSelect,
      orderBy: { createdAt: 'asc' },
    });
    return members.map(toView);
  });
}

/** Only an active member can be given work. Whoever has it already may keep it after leaving. */
export async function assertAssignable(tx: Tx, firmId: string, userId: string | null, before?: string | null): Promise<void> {
  if (!userId || userId === before) return;
  if ((await tx.firmMember.count({ where: { firmId, userId, status: 'ACTIVE' } })) === 0) {
    throw new AppError(404, 'MEMBER_NOT_FOUND', 'Team member not found');
  }
}

/** The person behind a link to a team member. */
export const personSelect = { userId: true, user: { select: { name: true } } } satisfies Prisma.FirmMemberSelect;

export const toPerson = (member: Prisma.FirmMemberGetPayload<{ select: typeof personSelect }> | null) =>
  member && { userId: member.userId, name: member.user.name };

export function updateMember(
  { firmId, userId }: AuthContext,
  memberId: string,
  input: UpdateMemberInput,
): Promise<MemberView> {
  return withFirm(firmId, async (tx) => {
    // One change at a time per firm. Otherwise two owners could remove each other and leave none.
    await lockFirm(tx, firmId);
    const actor = await tx.firmMember.findFirst({ where: { firmId, userId, status: 'ACTIVE', role: 'OWNER' } });
    if (!actor) throw new AppError(403, 'FORBIDDEN', 'Your role does not allow this action');

    const before = await tx.firmMember.findFirst({ where: { id: memberId, firmId }, select: memberSelect });
    if (!before) throw new AppError(404, 'MEMBER_NOT_FOUND', 'Team member not found');
    if (before.userId === userId) {
      throw new AppError(409, 'CANNOT_CHANGE_SELF', 'You cannot change your own role or status');
    }

    if (before.status === 'DISABLED' && input.status === 'ACTIVE') await assertTeamRoom(tx, firmId);

    const after = await tx.firmMember.update({
      where: { id: memberId, firmId },
      data: { ...(input.role && { role: input.role }), ...(input.status && { status: input.status }) },
      select: memberSelect,
    });
    if (before.role === 'OWNER' && (after.role !== 'OWNER' || after.status === 'DISABLED')) {
      // Otherwise an invitation to a number of their own would let them back in.
      await tx.invitation.updateMany({
        where: { firmId, invitedById: after.userId, acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    const entry = { firmId, actorId: userId, entityType: 'member', entityId: memberId } as const;
    if (before.role !== after.role) {
      await recordActivity(tx, {
        ...entry,
        action: 'member.role_changed',
        metadata: { name: after.user.name, from: before.role, to: after.role },
      });
    }
    if (before.status !== after.status) {
      const disabled = after.status === 'DISABLED';
      if (disabled) await revokeUserSessions(tx, after.userId, firmId);
      await recordActivity(tx, {
        ...entry,
        action: disabled ? 'member.disabled' : 'member.enabled',
        metadata: { name: after.user.name },
      });
    }
    return toView(after);
  });
}
