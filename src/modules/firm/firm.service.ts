import { withFirm } from '../../config/database.js';
import type { AuthContext } from '../../utils/request-context.js';
import { recordActivity } from '../activity/activity.service.js';
import type { UpdateFirmInput } from './firm.validation.js';

export function updateFirm({ firmId, userId }: AuthContext, input: UpdateFirmInput) {
  return withFirm(firmId, async (tx) => {
    const before = await tx.firm.findUniqueOrThrow({ where: { id: firmId }, select: { name: true } });
    const firm = await tx.firm.update({
      where: { id: firmId },
      data: input,
      select: { id: true, name: true },
    });
    if (before.name !== firm.name) {
      await recordActivity(tx, {
        firmId,
        actorId: userId,
        action: 'firm.renamed',
        entityType: 'firm',
        entityId: firmId,
        metadata: { from: before.name, to: firm.name },
      });
    }
    return firm;
  });
}
