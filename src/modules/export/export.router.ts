import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { limitPasswords, limitRequests } from '../../middlewares/rate-limit.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import { getAuth } from '../../utils/request-context.js';
import * as exportController from './export.controller.js';
import { requirePass } from './export.pass.js';
import { partParams, startExportBody } from './export.validation.js';

/** Not tied to a feature or a subscription: a chamber can always take its own data with it. */
export function createExportRouter(): Router {
  const router = Router();
  const downloads = limitRequests({ windowMinutes: 60, limit: 200, key: (_req, res) => getAuth(res).firmId });

  router.use(authenticate, requirePermission('firm:manage'));
  router.post('/', limitPasswords(), validateRequest({ body: startExportBody }), exportController.startExport);
  router.get('/records', requirePass, downloads, exportController.getRecords);
  router.get('/documents/:part', requirePass, downloads, validateRequest({ params: partParams }), exportController.getDocuments);
  return router;
}
