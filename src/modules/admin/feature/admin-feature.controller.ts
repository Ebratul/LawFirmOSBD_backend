import type { RequestHandler } from 'express';
import { getAdmin, getValidated } from '../../../utils/request-context.js';
import { sendResponse } from '../../../utils/send-response.js';
import * as adminFeatureService from './admin-feature.service.js';
import type { FeatureParams, UpdateFeatureInput } from './admin-feature.validation.js';

export const listFeatures: RequestHandler = async (_req, res) => {
  sendResponse(res, 200, await adminFeatureService.listFeatures());
};

export const updateFeature: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: FeatureParams; body: UpdateFeatureInput }>(res);
  await adminFeatureService.updateFeature(getAdmin(res).adminId, params, body);
  res.status(204).end();
};
