import type { RequestHandler } from 'express';
import { getAdmin, getValidated } from '../../../utils/request-context.js';
import { sendResponse } from '../../../utils/send-response.js';
import * as adminFirmService from './admin-firm.service.js';
import type {
  FirmParams,
  ListFirmsQuery,
  OverrideParams,
  SetOverrideInput,
  SetSubscriptionInput,
  UpdateFirmInput,
} from './admin-firm.validation.js';

export const listFirms: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: ListFirmsQuery }>(res);
  const { items, total } = await adminFirmService.listFirms(query);
  sendResponse(res, 200, items, { page: query.page, limit: query.limit, total });
};

export const getFirm: RequestHandler = async (_req, res) => {
  const { params } = getValidated<{ params: FirmParams }>(res);
  sendResponse(res, 200, await adminFirmService.getFirm(params.firmId));
};

export const updateFirm: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: FirmParams; body: UpdateFirmInput }>(res);
  sendResponse(res, 200, await adminFirmService.updateFirm(getAdmin(res).adminId, params.firmId, body));
};

export const setSubscription: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: FirmParams; body: SetSubscriptionInput }>(res);
  await adminFirmService.setSubscription(getAdmin(res).adminId, params.firmId, body);
  res.status(204).end();
};

export const setOverride: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: OverrideParams; body: SetOverrideInput }>(res);
  await adminFirmService.setOverride(getAdmin(res).adminId, params, body);
  res.status(204).end();
};

export const removeOverride: RequestHandler = async (_req, res) => {
  const { params } = getValidated<{ params: OverrideParams }>(res);
  await adminFirmService.removeOverride(getAdmin(res).adminId, params);
  res.status(204).end();
};
