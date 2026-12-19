import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requireFeature } from '../../middlewares/require-feature.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as feeController from './fee.controller.js';
import {
  accountQuery, cancelPaymentBody, feeBody, feeParams, listDuesQuery, listFeesQuery, listPaymentsQuery, newFeeBody, oneAccountQuery,
  paymentBody,  paymentParams,
} from './fee.validation.js';

const read = [requirePermission('fee:read'), requireFeature('FEES')];
const write = [requirePermission('fee:write'), requireFeature('FEES')];
/** Without `fee:read`, the service shows a person only the payments they received. */
const receive = [requirePermission('payment:receive'), requireFeature('FEES')];

export const feeRouter = Router();

feeRouter.use(authenticate);
feeRouter.get('/', read, validateRequest({ query: listFeesQuery }), feeController.listFees);
feeRouter.get('/totals', read, validateRequest({ query: accountQuery }), feeController.getTotals);
feeRouter.get('/due', receive, validateRequest({ query: oneAccountQuery }), feeController.getDue);
feeRouter.get('/dues', read, validateRequest({ query: listDuesQuery }), feeController.listDues);
feeRouter.post('/', write, validateRequest({ body: newFeeBody }), feeController.createFee);
feeRouter.put('/:feeId', write, validateRequest({ params: feeParams, body: feeBody }), feeController.updateFee);
feeRouter.post('/:feeId/cancel', write, validateRequest({ params: feeParams }), feeController.cancelFee);

/** What the firm receives from its clients. What firms pay us belongs to the subscription. */
export const feePaymentRouter = Router();

feePaymentRouter.use(authenticate);
feePaymentRouter.get('/', receive, validateRequest({ query: listPaymentsQuery }), feeController.listPayments);
feePaymentRouter.post('/', receive, validateRequest({ body: paymentBody }), feeController.receivePayment);
feePaymentRouter.get('/:paymentId', receive, validateRequest({ params: paymentParams }), feeController.getPayment);
feePaymentRouter.post('/:paymentId/cancel', write, validateRequest({ params: paymentParams, body: cancelPaymentBody }), feeController.cancelPayment);
