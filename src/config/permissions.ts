import type { MemberRole } from '../generated/prisma/client.js';

/** `<module>:<action>`. Add a module's permissions here when the module is built. */
export type Permission =
  | 'firm:manage'
  | 'member:read'
  | 'member:manage'
  | 'activity:read'
  | 'subscription:read'
  | 'client:read'
  | 'client:write'
  | 'case:read'
  | 'case:write'
  | 'case:close'
  | 'task:read'
  | 'task:write'
  | 'calendar:read'
  | 'calendar:write'
  | 'document:read'
  | 'document:write'
  | 'fee:read'
  | 'fee:write'
  | 'payment:receive'
  | 'sms:read'
  | 'sms:send'
  | 'template:write'
  | 'note:read'
  | 'note:write'
  | 'report:read';

/**
 * Everyone who does court work. The clerk (muhuri) keeps the diary, so they can write too.
 * Clients hand cash to whoever is at court, so each of them can give a receipt. They see only their own receipts.
 */
const COURT_WORK = [
  'member:read', 'client:read', 'client:write', 'case:read', 'case:write',
  'task:read', 'task:write', 'calendar:read', 'calendar:write',
  'document:read', 'document:write', 'sms:read', 'sms:send', 'note:read', 'note:write',
  'payment:receive',
] as const;

/** The chamber's money: fees, totals, everyone's receipts, and cancelling one. The person who took the cash cannot cancel it. */
const ACCOUNTS = ['fee:read', 'fee:write', 'payment:receive'] as const;

/** `case:*` also covers the hearings of a case, and `calendar:*` covers appointments. */
const ROLE_PERMISSIONS: Record<MemberRole, readonly Permission[]> = {
  // A report adds up the whole chamber. Its money part also needs `fee:read`.
  OWNER: [...COURT_WORK, ...ACCOUNTS, 'report:read', 'template:write', 'case:close', 'firm:manage', 'member:manage', 'activity:read', 'subscription:read'],
  LAWYER: [...COURT_WORK, 'report:read', 'template:write', 'case:close'],
  JUNIOR: COURT_WORK,
  CLERK: COURT_WORK,
  // No documents: they are privileged, and the accounts do not need them.
  ACCOUNTANT: [...ACCOUNTS, 'report:read', 'member:read', 'subscription:read', 'client:read', 'case:read', 'task:read', 'task:write', 'calendar:read'],
};

export function permissionsFor(role: MemberRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

export function can(role: MemberRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
