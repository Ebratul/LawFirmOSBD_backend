import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requireFeature } from '../../middlewares/require-feature.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as calendarController from './calendar.controller.js';
import { calendarQuery } from './calendar.validation.js';

export const calendarRouter = Router();

calendarRouter.get(
  '/',
  authenticate,
  requirePermission('calendar:read'),
  requireFeature('CALENDAR'),
  validateRequest({ query: calendarQuery }),
  calendarController.getCalendar,
);
