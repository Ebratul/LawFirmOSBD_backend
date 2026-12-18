import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import * as activityService from './activity.service.js';
import type { ListActivityQuery } from './activity.validation.js';

export const listActivity: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: ListActivityQuery }>(res);
  const { items, total } = await activityService.listActivity(getAuth(res).firmId, query);
  sendResponse(res, 200, items, { page: query.page, limit: query.limit, total });
};
