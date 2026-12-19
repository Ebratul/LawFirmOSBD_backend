import { lockFirm, withFirm, withSystem, type Tx } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';
import { hashPassword, hashToken, newToken, verifyPassword } from '../../utils/crypto.js';
import { maskPhone } from '../../utils/phone.js';
import type { AuthContext } from '../../utils/request-context.js';
import type { SignedIn } from '../../utils/session-cookie.js';
import { sendSms } from '../../utils/sms.js';
import { openFirm } from '../firm/firm.access.js';
import { recordActivity } from '../activity/activity.service.js';
import { assertTeamRoom, consumeMonthly } from '../entitlement/entitlement.service.js';
import { createSession } from '../auth/session.service.js';
import type { AcceptInvitationInput, CreateInvitationInput } from './invitation.validation.js';

const EXPIRY_DAYS = 7;

const invitationSelect = { id: true, phone: true, role: true, expiresAt: true, createdAt: true } as const;

const pending = () => ({ acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } });

export function listInvitations(firmId: string) {
  return withFirm(firmId, (tx) =>
    tx.invitation.findMany({
      where: { firmId, ...pending() },
      select: invitationSelect,
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
  );
}

/** The link goes only to the invited phone by SMS. Having it proves who owns the number, so the API never returns it. */
export async function createInvitation({ firmId, userId }: AuthContext, input: CreateInvitationInput) {
  const token = newToken();
  const { invitation, firmName } = await withFirm(firmId, async (tx) => {
    await lockFirm(tx, firmId);
    const member = await tx.firmMember.findFirst({
      where: { firmId, status: 'ACTIVE', user: { phone: input.phone } },
      select: { id: true },
    });
    if (member) throw new AppError(409, 'ALREADY_MEMBER', 'This person is already on the team');

    await tx.invitation.updateMany({
      where: { firmId, phone: input.phone, ...pending() },
      data: { revokedAt: new Date() },
    });
    const waiting = await tx.invitation.count({ where: { firmId, ...pending() } });
    await assertTeamRoom(tx, firmId, waiting);
    await consumeMonthly(tx, firmId, 'SMS');
    const invitation = await tx.invitation.create({
      data: {
        firmId,
        phone: input.phone,
        role: input.role,
        tokenHash: hashToken(token),
        invitedById: userId,
        expiresAt: new Date(Date.now() + EXPIRY_DAYS * 24 * 60 * 60 * 1000),
      },
      select: invitationSelect,
    });
    await recordActivity(tx, {
      firmId,
      actorId: userId,
      action: 'invitation.sent',
      entityType: 'invitation',
      entityId: invitation.id,
      metadata: { phone: input.phone, role: input.role },
    });
    const firm = await tx.firm.findUniqueOrThrow({ where: { id: firmId }, select: { name: true } });
    return { invitation, firmName: firm.name };
  });

  sendSms(
    input.phone,
    `${firmName} আপনাকে LawFirmOSBD-তে যোগ দিতে আমন্ত্রণ জানিয়েছে: ${env.APP_URL}/invite/${token}`,
  );
  return invitation;
}

export function revokeInvitation({ firmId, userId }: AuthContext, invitationId: string): Promise<void> {
  return withFirm(firmId, async (tx) => {
    const { count } = await tx.invitation.updateMany({
      where: { id: invitationId, firmId, ...pending() },
      data: { revokedAt: new Date() },
    });
    if (count === 0) throw new AppError(404, 'INVITATION_NOT_FOUND', 'Invitation not found');
    await recordActivity(tx, {
      firmId,
      actorId: userId,
      action: 'invitation.revoked',
      entityType: 'invitation',
      entityId: invitationId,
    });
  });
}

async function findPending(tx: Tx, token: string) {
  const invitation = await tx.invitation.findFirst({
    where: { tokenHash: hashToken(token), ...pending(), firm: openFirm() },
    include: { firm: { select: { name: true } } },
  });
  if (!invitation) throw new AppError(404, 'INVITATION_INVALID', 'This invitation has expired or was cancelled');
  const user = await tx.user.findUnique({ where: { phone: invitation.phone } });
  return { invitation, user };
}

export function lookupInvitation(token: string) {
  return withSystem(async (tx) => {
    const { invitation, user } = await findPending(tx, token);
    return {
      firmName: invitation.firm.name,
      role: invitation.role,
      phone: maskPhone(invitation.phone),
      hasAccount: user !== null,
    };
  });
}

export async function acceptInvitation(
  input: AcceptInvitationInput,
  userAgent: string | undefined,
): Promise<SignedIn> {
  // Hashing is slow, so do it before opening the write transaction.
  const { user: existing } = await withSystem((tx) => findPending(tx, input.token));
  let passwordHash: string | undefined;
  if (existing) {
    if (!(await verifyPassword(existing.passwordHash, input.password))) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'The phone number or password is wrong');
    }
  } else {
    if (!('name' in input)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [
        { path: 'body.name', message: 'Name is required for a new account' },
      ]);
    }
    passwordHash = await hashPassword(input.password);
  }

  return withSystem(async (tx) => {
    const { invitation, user: current } = await findPending(tx, input.token);
    await lockFirm(tx, invitation.firmId);
    await assertTeamRoom(tx, invitation.firmId);
    const claimed = await tx.invitation.updateMany({
      where: { id: invitation.id, ...pending() },
      data: { acceptedAt: new Date() },
    });
    if (claimed.count === 0 || current?.id !== existing?.id) {
      throw new AppError(404, 'INVITATION_INVALID', 'This invitation has expired or was cancelled');
    }

    const user =
      current ??
      (await tx.user.create({
        data: { name: (input as { name: string }).name, phone: invitation.phone, passwordHash: passwordHash! },
      }));
    const { firmId, role } = invitation;
    const member = await tx.firmMember.upsert({
      where: { firmId_userId: { firmId, userId: user.id } },
      create: { firmId, userId: user.id, role },
      update: { role, status: 'ACTIVE' },
    });
    await recordActivity(tx, {
      firmId,
      actorId: user.id,
      action: 'member.joined',
      entityType: 'member',
      entityId: member.id,
      metadata: { name: user.name, role },
    });
    // The link came by SMS, so it proves who owns the phone.
    return createSession(tx, { userId: user.id, firmId, userAgent, device: 'new' });
  });
}
