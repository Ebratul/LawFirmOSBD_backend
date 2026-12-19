import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import * as deletionService from './deletion.service.js';
import * as firmService from './firm.service.js';
import type { RequestDeletionInput, UpdateFirmInput } from './firm.validation.js';

export const updateFirm: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: UpdateFirmInput }>(res);
  sendResponse(res, 200, await firmService.updateFirm(getAuth(res), body));
};

export const requestDeletion: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: RequestDeletionInput }>(res);
  sendResponse(res, 200, await deletionService.requestDeletion(getAuth(res), body));
};

export const cancelDeletion: RequestHandler = async (_req, res) => {
  await deletionService.cancelDeletion(getAuth(res));
  res.status(204).end();
};
