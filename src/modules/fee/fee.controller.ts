import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import * as feeService from './fee.service.js';
import type {
  AccountQuery, CancelPaymentInput, FeeInput, FeeParams, ListDuesQuery, ListFeesQuery, ListPaymentsQuery, NewFeeInput,
  OneAccountQuery,  PaymentInput, PaymentParams,
} from './fee.validation.js';
import * as paymentService from './payment.service.js';

export const getTotals: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: AccountQuery }>(res);
  sendResponse(res, 200, await feeService.getFeeTotals(getAuth(res).firmId, query));
};

export const getDue: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: OneAccountQuery }>(res);
  sendResponse(res, 200, await feeService.getAccountDue(getAuth(res).firmId, query));
};

export const listDues: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: ListDuesQuery }>(res);
  const { items, total } = await feeService.listDues(getAuth(res).firmId, query);
  sendResponse(res, 200, items, { page: query.page, limit: query.limit, total });
};

export const listFees: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: ListFeesQuery }>(res);
  const { items, total } = await feeService.listFees(getAuth(res).firmId, query);
  sendResponse(res, 200, items, { page: query.page, limit: query.limit, total });
};

export const createFee: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: NewFeeInput }>(res);
  sendResponse(res, 201, await feeService.createFee(getAuth(res), body));
};

export const updateFee: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: FeeParams; body: FeeInput }>(res);
  await feeService.updateFee(getAuth(res), params.feeId, body);
  res.status(204).end();
};

export const cancelFee: RequestHandler = async (_req, res) => {
  const { params } = getValidated<{ params: FeeParams }>(res);
  await feeService.cancelFee(getAuth(res), params.feeId);
  res.status(204).end();
};

export const listPayments: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: ListPaymentsQuery }>(res);
  const { items, total } = await paymentService.listPayments(getAuth(res), query);
  sendResponse(res, 200, items, { page: query.page, limit: query.limit, total });
};

export const getPayment: RequestHandler = async (_req, res) => {
  const { params } = getValidated<{ params: PaymentParams }>(res);
  sendResponse(res, 200, await paymentService.getPayment(getAuth(res), params.paymentId));
};

export const receivePayment: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: PaymentInput }>(res);
  sendResponse(res, 201, await paymentService.receivePayment(getAuth(res), body));
};

export const cancelPayment: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: PaymentParams; body: CancelPaymentInput }>(res);
  await paymentService.cancelPayment(getAuth(res), params.paymentId, body.reason);
  res.status(204).end();
};
