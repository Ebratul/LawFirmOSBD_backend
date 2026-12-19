import type { RequestHandler } from 'express';
import { sendResponse } from '../../utils/send-response.js';
import * as healthService from './health.service.js';

export const getHealth: RequestHandler = async (_req, res) => {
  sendResponse(res, 200, await healthService.getHealth());
};
