import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requireFeature } from '../../middlewares/require-feature.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as messageController from './message.controller.js';
import { templateBody, templateParams } from './message.validation.js';

const feature = requireFeature('COMMUNICATION');
const write = [requirePermission('template:write'), feature];

export const templateRouter = Router();

templateRouter.use(authenticate);
templateRouter.get('/', requirePermission('sms:read'), feature, messageController.listTemplates);
templateRouter.post('/', write, validateRequest({ body: templateBody }), messageController.createTemplate);
templateRouter.put('/:templateId', write, validateRequest({ params: templateParams, body: templateBody }), messageController.updateTemplate);
templateRouter.post('/:templateId/remove', write, validateRequest({ params: templateParams }), messageController.removeTemplate);
