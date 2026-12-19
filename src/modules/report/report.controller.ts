import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import * as reportService from './report.service.js';
import type { MonthQuery } from './report.validation.js';

export const getMonthReport: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: MonthQuery }>(res);
  sendResponse(res, 200, await reportService.getMonthReport(getAuth(res), query.month));
};

export const getOpenCases: RequestHandler = async (_req, res) => {
  sendResponse(res, 200, await reportService.getOpenCases(getAuth(res).firmId));
};
