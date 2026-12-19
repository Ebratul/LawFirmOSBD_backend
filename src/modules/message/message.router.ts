import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requireFeature } from '../../middlewares/require-feature.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as messageController from './message.controller.js';
import { listMessagesQuery, messageBody } from './message.validation.js';

const feature = requireFeature('COMMUNICATION');

/** SMS to clients: the log, and sending one by hand. Reminders are sent by the module `reminder`. */
export const messageRouter = Router();

messageRouter.use(authenticate);
messageRouter.get('/', requirePermission('sms:read'), feature, validateRequest({ query: listMessagesQuery }), messageController.listMessages);
messageRouter.post('/', requirePermission('sms:send'), feature, validateRequest({ body: messageBody }), messageController.sendMessage);
