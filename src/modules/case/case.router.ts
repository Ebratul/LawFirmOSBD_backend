import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requireFeature } from '../../middlewares/require-feature.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as caseController from './case.controller.js';
import { caseBody, caseParams, closeCaseBody, listCasesQuery } from './case.validation.js';

const feature = requireFeature('CASES');
const read = [requirePermission('case:read'), feature];
const write = [requirePermission('case:write'), feature];
const close = [requirePermission('case:close'), feature];
const params = validateRequest({ params: caseParams });

export const caseRouter = Router();

caseRouter.use(authenticate);
caseRouter.get('/', read, validateRequest({ query: listCasesQuery }), caseController.listCases);
caseRouter.post('/', write, validateRequest({ body: caseBody }), caseController.createCase);
caseRouter.get('/:caseId', read, params, caseController.getCase);
caseRouter.put('/:caseId', write, validateRequest({ params: caseParams, body: caseBody }), caseController.updateCase);
caseRouter.post('/:caseId/close', close, validateRequest({ params: caseParams, body: closeCaseBody }), caseController.closeCase);
caseRouter.post('/:caseId/reopen', close, params, caseController.reopenCase);
