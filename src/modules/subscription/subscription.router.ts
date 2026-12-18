import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import * as subscriptionController from './subscription.controller.js';

export const subscriptionRouter = Router();

subscriptionRouter.get('/', authenticate, requirePermission('subscription:read'), subscriptionController.getSubscription);
