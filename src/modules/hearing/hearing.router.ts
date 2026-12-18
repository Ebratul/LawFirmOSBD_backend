import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requireFeature } from '../../middlewares/require-feature.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import { pageQuerySchema } from '../../utils/pagination.js';
import { caseParams } from '../case/case.validation.js';
import * as hearingController from './hearing.controller.js';
import { hearingParams, listHearingsQuery, resultBody, scheduleBody, updateHearingBody } from './hearing.validation.js';

const read = [requirePermission('case:read'), requireFeature('HEARINGS')];
const write = [requirePermission('case:write'), requireFeature('HEARINGS')];

/** Mounted at /cases/:caseId/hearings. */
export const caseHearingRouter = Router({ mergeParams: true });
caseHearingRouter.use(authenticate);
caseHearingRouter.get('/', read, validateRequest({ params: caseParams, query: pageQuerySchema }), hearingController.listCaseHearings);
caseHearingRouter.post('/', write, validateRequest({ params: caseParams, body: scheduleBody }), hearingController.scheduleHearing);

export const hearingRouter = Router();
hearingRouter.use(authenticate);
hearingRouter.get('/', read, validateRequest({ query: listHearingsQuery }), hearingController.listHearings);
hearingRouter.patch('/:hearingId', write, validateRequest({ params: hearingParams, body: updateHearingBody }), hearingController.updateHearing);
hearingRouter.post('/:hearingId/result', write, validateRequest({ params: hearingParams, body: resultBody }), hearingController.recordResult);
