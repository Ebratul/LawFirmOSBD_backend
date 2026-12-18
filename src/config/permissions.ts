import type { MemberRole } from '../generated/prisma/client.js';

/** `<module>:<action>`. Add a module's permissions here when the module is built. */
export type Permission =
  | 'firm:manage'
  | 'member:read'
  | 'member:manage'
  | 'activity:read'
  | 'subscription:read';

const ROLE_PERMISSIONS: Record<MemberRole, readonly Permission[]> = {
  OWNER: ['firm:manage', 'member:read', 'member:manage', 'activity:read', 'subscription:read'],
  LAWYER: ['member:read'],
  JUNIOR: ['member:read'],
  CLERK: ['member:read'],
  ACCOUNTANT: ['member:read', 'subscription:read'],
};

export function permissionsFor(role: MemberRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

export function can(role: MemberRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
