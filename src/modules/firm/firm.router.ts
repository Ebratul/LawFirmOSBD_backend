import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { limitPasswords } from '../../middlewares/rate-limit.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as firmController from './firm.controller.js';
import { requestDeletionBody, updateFirmBody } from './firm.validation.js';

export function createFirmRouter(): Router {
  const router = Router();
  router.use(authenticate, requirePermission('firm:manage'));
  router.patch('/', validateRequest({ body: updateFirmBody }), firmController.updateFirm);
  router.post('/deletion', limitPasswords(), validateRequest({ body: requestDeletionBody }), firmController.requestDeletion);
  router.delete('/deletion', firmController.cancelDeletion);
  return router;
}
