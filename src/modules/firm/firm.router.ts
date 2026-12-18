import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as firmController from './firm.controller.js';
import { updateFirmBody } from './firm.validation.js';

export const firmRouter = Router();

firmRouter.patch(
  '/',
  authenticate,
  requirePermission('firm:manage'),
  validateRequest({ body: updateFirmBody }),
  firmController.updateFirm,
);
