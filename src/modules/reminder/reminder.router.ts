import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requireFeature } from '../../middlewares/require-feature.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as reminderController from './reminder.controller.js';
import { listQuery, settingsBody } from './reminder.validation.js';

const read = [requirePermission('sms:read'), requireFeature('COMMUNICATION')];
/** SMS to clients goes out in the chamber's name and costs money, so only its head decides. */
const manage = [requirePermission('firm:manage'), requireFeature('COMMUNICATION')];

export const reminderRouter = Router();

reminderRouter.use(authenticate);
reminderRouter.get('/settings', read, reminderController.getSettings);
reminderRouter.put('/settings', manage, validateRequest({ body: settingsBody }), reminderController.updateSettings);
reminderRouter.get('/tomorrow', read, validateRequest({ query: listQuery }), reminderController.listTomorrow);
reminderRouter.get('/messages', read, validateRequest({ query: listQuery }), reminderController.listMessages);
