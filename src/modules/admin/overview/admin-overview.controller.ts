import type { RequestHandler } from 'express';
import { sendResponse } from '../../../utils/send-response.js';
import * as adminOverviewService from './admin-overview.service.js';

export const getOverview: RequestHandler = async (_req, res) => {
  sendResponse(res, 200, await adminOverviewService.getOverview());
};
