import type { RequestHandler } from 'express';
import { getAuth } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import * as subscriptionService from './subscription.service.js';

export const getSubscription: RequestHandler = async (_req, res) => {
  sendResponse(res, 200, await subscriptionService.getSubscription(getAuth(res).firmId));
};
