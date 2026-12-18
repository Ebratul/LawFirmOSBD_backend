import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import * as caseService from './case.service.js';
import type { CaseInput, CaseParams, CloseCaseInput, ListCasesQuery } from './case.validation.js';

export const listCases: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: ListCasesQuery }>(res);
  const { items, total } = await caseService.listCases(getAuth(res).firmId, query);
  sendResponse(res, 200, items, { page: query.page, limit: query.limit, total });
};

export const getCase: RequestHandler = async (_req, res) => {
  const { params } = getValidated<{ params: CaseParams }>(res);
  sendResponse(res, 200, await caseService.getCase(getAuth(res).firmId, params.caseId));
};

export const createCase: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: CaseInput }>(res);
  sendResponse(res, 201, await caseService.createCase(getAuth(res), body));
};

export const updateCase: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: CaseParams; body: CaseInput }>(res);
  await caseService.updateCase(getAuth(res), params.caseId, body);
  res.status(204).end();
};

export const closeCase: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: CaseParams; body: CloseCaseInput }>(res);
  await caseService.closeCase(getAuth(res), params.caseId, body);
  res.status(204).end();
};

export const reopenCase: RequestHandler = async (_req, res) => {
  const { params } = getValidated<{ params: CaseParams }>(res);
  await caseService.reopenCase(getAuth(res), params.caseId);
  res.status(204).end();
};
