import { db, type Tx } from '../../../config/database.js';
import { toSkipTake } from '../../../utils/pagination.js';
import type { ListAuditQuery } from './admin-audit.validation.js';

export type AdminAction =
  | 'admin.signed_in'
  | 'firm.suspended'
  | 'firm.activated'
  | 'subscription.changed'
  | 'override.set'
  | 'override.removed'
  | 'feature.switched_on'
  | 'feature.switched_off'
  | 'plan.created'
  | 'plan.updated';

interface NewAudit {
  adminId: string;
  action: AdminAction;
  firmId?: string;
  metadata?: Record<string, string>;
}

/** Call inside the transaction that makes the change. */
export async function recordAudit(tx: Tx, audit: NewAudit): Promise<void> {
  await tx.adminAuditLog.create({ data: audit });
}

export async function listAudit(query: ListAuditQuery) {
  const where = query.firmId ? { firmId: query.firmId } : {};
  const items = await db.adminAuditLog.findMany({
    where,
    select: {
      id: true,
      action: true,
      metadata: true,
      createdAt: true,
      firmId: true,
      admin: { select: { id: true, name: true } },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    ...toSkipTake(query),
  });
  return { items, total: await db.adminAuditLog.count({ where }) };
}
