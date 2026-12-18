import { withFirm, type Tx } from '../../config/database.js';
import { toSkipTake } from '../../utils/pagination.js';
import type { NewActivity } from './activity.interface.js';
import type { ListActivityQuery } from './activity.validation.js';

/** Call inside the transaction that makes the change, so both are saved or neither is. */
export async function recordActivity(tx: Tx, activity: NewActivity): Promise<void> {
  await tx.activityLog.create({ data: activity });
}

export function listActivity(firmId: string, query: ListActivityQuery) {
  return withFirm(firmId, async (tx) => {
    const items = await tx.activityLog.findMany({
      where: { firmId },
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        metadata: true,
        createdAt: true,
        actor: { select: { id: true, name: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...toSkipTake(query),
    });
    const total = await tx.activityLog.count({ where: { firmId } });
    return { items, total };
  });
}
