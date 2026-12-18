import type { RequestHandler } from 'express';
import { getValidated } from '../../../utils/request-context.js';
import { sendResponse } from '../../../utils/send-response.js';
import * as auditService from './admin-audit.service.js';
import type { ListAuditQuery } from './admin-audit.validation.js';

export const listAudit: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: ListAuditQuery }>(res);
  const { items, total } = await auditService.listAudit(query);
  sendResponse(res, 200, items, { page: query.page, limit: query.limit, total });
};
