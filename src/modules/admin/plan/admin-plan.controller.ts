import type { RequestHandler } from 'express';
import { getAdmin, getValidated } from '../../../utils/request-context.js';
import { sendResponse } from '../../../utils/send-response.js';
import * as adminPlanService from './admin-plan.service.js';
import type { PlanInput, PlanParams } from './admin-plan.validation.js';

export const listPlans: RequestHandler = async (_req, res) => {
  sendResponse(res, 200, await adminPlanService.listPlans());
};

export const createPlan: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: PlanInput }>(res);
  sendResponse(res, 201, await adminPlanService.createPlan(getAdmin(res).adminId, body));
};

export const updatePlan: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: PlanParams; body: PlanInput }>(res);
  await adminPlanService.updatePlan(getAdmin(res).adminId, params.planId, body);
  res.status(204).end();
};
