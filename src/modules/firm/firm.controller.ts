import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import * as firmService from './firm.service.js';
import type { UpdateFirmInput } from './firm.validation.js';

export const updateFirm: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: UpdateFirmInput }>(res);
  sendResponse(res, 200, await firmService.updateFirm(getAuth(res), body));
};
