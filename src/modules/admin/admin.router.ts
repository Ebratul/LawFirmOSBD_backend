import { Router, type Response } from 'express';
import { authenticateAdmin } from '../../middlewares/authenticate-admin.js';
import { limitRequests } from '../../middlewares/rate-limit.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import { getValidated } from '../../utils/request-context.js';
import * as audit from './audit/admin-audit.controller.js';
import { listAuditQuery } from './audit/admin-audit.validation.js';
import * as auth from './auth/admin-auth.controller.js';
import { adminCodeBody, adminLoginBody, type AdminCodeInput } from './auth/admin-auth.validation.js';
import * as feature from './feature/admin-feature.controller.js';
import { featureParams, updateFeatureBody } from './feature/admin-feature.validation.js';
import * as firm from './firm/admin-firm.controller.js';
import {
  firmParams,
  listFirmsQuery,
  overrideParams,
  setOverrideBody,
  setSubscriptionBody,
  updateFirmBody,
} from './firm/admin-firm.validation.js';
import * as overview from './overview/admin-overview.controller.js';
import * as plan from './plan/admin-plan.controller.js';
import { planBody, planParams } from './plan/admin-plan.validation.js';

/** Everything for our own staff. A factory, so each app instance has its own rate-limit counters. */
export function createAdminRouter(): Router {
  const router = Router();

  const ipLimit = limitRequests({ windowMinutes: 15, limit: 20, onlyFailures: true });
  const phoneLimit = limitRequests({
    windowMinutes: 15,
    limit: 5,
    onlyFailures: true,
    key: (_req, res: Response) => getValidated<{ body: AdminCodeInput }>(res).body.phone,
  });
  router.post('/auth/code', ipLimit, validateRequest({ body: adminCodeBody }), phoneLimit, auth.requestCode);
  router.post('/auth/login', ipLimit, validateRequest({ body: adminLoginBody }), phoneLimit, auth.login);

  // Every route below needs a Super Admin. Keep this line above them.
  router.use(authenticateAdmin);
  router.get('/auth/me', auth.getMe);
  router.post('/auth/logout', auth.logout);

  router.get('/overview', overview.getOverview);

  router.get('/firms', validateRequest({ query: listFirmsQuery }), firm.listFirms);
  router.get('/firms/:firmId', validateRequest({ params: firmParams }), firm.getFirm);
  router.patch('/firms/:firmId', validateRequest({ params: firmParams, body: updateFirmBody }), firm.updateFirm);
  router.put(
    '/firms/:firmId/subscription',
    validateRequest({ params: firmParams, body: setSubscriptionBody }),
    firm.setSubscription,
  );
  router.put(
    '/firms/:firmId/features/:key',
    validateRequest({ params: overrideParams, body: setOverrideBody }),
    firm.setOverride,
  );
  router.delete('/firms/:firmId/features/:key', validateRequest({ params: overrideParams }), firm.removeOverride);

  router.get('/plans', plan.listPlans);
  router.post('/plans', validateRequest({ body: planBody }), plan.createPlan);
  router.put('/plans/:planId', validateRequest({ params: planParams, body: planBody }), plan.updatePlan);

  router.get('/features', feature.listFeatures);
  router.patch('/features/:key', validateRequest({ params: featureParams, body: updateFeatureBody }), feature.updateFeature);

  router.get('/audit', validateRequest({ query: listAuditQuery }), audit.listAudit);

  return router;
}
