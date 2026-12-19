import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requireFeature } from '../../middlewares/require-feature.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as reportController from './report.controller.js';
import { monthQuery } from './report.validation.js';

const read = [requirePermission('report:read'), requireFeature('REPORTS')];

export const reportRouter = Router();

reportRouter.use(authenticate);
reportRouter.get('/month', read, validateRequest({ query: monthQuery }), reportController.getMonthReport);
reportRouter.get('/open-cases', read, reportController.getOpenCases);
