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
  | 'fee:write';

/** Everyone who does court work. The clerk (muhuri) keeps the diary, so they can write too. */
const COURT_WORK = [
  'member:read', 'client:read', 'client:write', 'case:read', 'case:write',
  'task:read', 'task:write', 'calendar:read', 'calendar:write',
  'document:read', 'document:write',
] as const;

/** The chamber's money. Not for everyone: the head of chamber decides who keeps the accounts. */
const ACCOUNTS = ['fee:read', 'fee:write'] as const;

/** `case:*` also covers the hearings of a case, and `calendar:*` covers appointments. */
const ROLE_PERMISSIONS: Record<MemberRole, readonly Permission[]> = {
  OWNER: [...COURT_WORK, ...ACCOUNTS, 'case:close', 'firm:manage', 'member:manage', 'activity:read', 'subscription:read'],
  LAWYER: [...COURT_WORK, 'case:close'],
  JUNIOR: COURT_WORK,
  CLERK: COURT_WORK,
  // No documents: they are privileged, and the accounts do not need them.
  ACCOUNTANT: [...ACCOUNTS, 'member:read', 'subscription:read', 'client:read', 'case:read', 'task:read', 'task:write', 'calendar:read'],
};

export function permissionsFor(role: MemberRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

export function can(role: MemberRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
