import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import type { CaseParams } from '../case/case.validation.js';
import * as hearingService from './hearing.service.js';
import type {
  HearingParams,
  ListHearingsQuery,
  PageQuery,
  ResultInput,
  ScheduleInput,
  UpdateHearingInput,
} from './hearing.validation.js';

export const listHearings: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: ListHearingsQuery }>(res);
  const { items, total } = await hearingService.listHearings(getAuth(res).firmId, query);
  sendResponse(res, 200, items, { page: query.page, limit: query.limit, total });
};

export const listCaseHearings: RequestHandler = async (_req, res) => {
  const { params, query } = getValidated<{ params: CaseParams; query: PageQuery }>(res);
  const { items, total } = await hearingService.listCaseHearings(getAuth(res).firmId, params.caseId, query);
  sendResponse(res, 200, items, { page: query.page, limit: query.limit, total });
};

export const scheduleHearing: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: CaseParams; body: ScheduleInput }>(res);
  sendResponse(res, 201, await hearingService.scheduleHearing(getAuth(res), params.caseId, body));
};

export const updateHearing: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: HearingParams; body: UpdateHearingInput }>(res);
  await hearingService.updateHearing(getAuth(res), params.hearingId, body);
  res.status(204).end();
};

export const recordResult: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: HearingParams; body: ResultInput }>(res);
  await hearingService.recordResult(getAuth(res), params.hearingId, body);
  res.status(204).end();
};
