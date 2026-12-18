import type { RequestHandler } from 'express';
import { withFirm } from '../config/database.js';
import type { FeatureKey } from '../config/features.js';
import { assertFeature, loadEntitlements } from '../modules/entitlement/entitlement.service.js';
import { getAuth } from '../utils/request-context.js';

/** Blocks a locked feature at once, and blocks changes after the subscription ends. Reads stay open. */
export function requireFeature(key: FeatureKey): RequestHandler {
  return async (req, res, next) => {
    const { firmId } = getAuth(res);
    const entitlements = await withFirm(firmId, (tx) => loadEntitlements(tx, firmId));
    assertFeature(entitlements, key, req.method !== 'GET' && req.method !== 'HEAD');
    next();
  };
}
