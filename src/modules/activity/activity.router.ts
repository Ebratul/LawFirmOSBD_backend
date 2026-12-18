import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as activityController from './activity.controller.js';
import { listActivityQuery } from './activity.validation.js';

export const activityRouter = Router();

activityRouter.get(
  '/',
  authenticate,
  requirePermission('activity:read'),
  validateRequest({ query: listActivityQuery }),
  activityController.listActivity,
);
