import type { RequestHandler } from 'express';
import { sendResponse } from '../../utils/send-response.js';
import * as planService from './plan.service.js';

export const getOffer: RequestHandler = async (_req, res) => {
  sendResponse(res, 200, await planService.getOffer());
};
