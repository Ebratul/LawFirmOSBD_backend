import { db } from '../../../config/database.js';
import { recordAudit } from '../audit/admin-audit.service.js';
import type { FeatureParams, UpdateFeatureInput } from './admin-feature.validation.js';

export const listFeatures = () =>
  db.feature.findMany({ select: { key: true, kind: true, isActive: true }, orderBy: { sortOrder: 'asc' } });

/** The emergency switch, for every firm at once. */
export async function updateFeature(adminId: string, { key }: FeatureParams, input: UpdateFeatureInput): Promise<void> {
  await db.$transaction(async (tx) => {
    const { count } = await tx.feature.updateMany({ where: { key, isActive: !input.isActive }, data: input });
    if (count === 0) return;
    await recordAudit(tx, {
      adminId,
      action: input.isActive ? 'feature.switched_on' : 'feature.switched_off',
      metadata: { feature: key },
    });
  });
}
