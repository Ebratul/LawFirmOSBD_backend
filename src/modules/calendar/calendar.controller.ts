import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import * as calendarService from './calendar.service.js';
import type { CalendarQuery } from './calendar.validation.js';

export const getCalendar: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: CalendarQuery }>(res);
  sendResponse(res, 200, await calendarService.getCalendar(getAuth(res).firmId, query));
};
