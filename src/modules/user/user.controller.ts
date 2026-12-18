import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import * as userService from './user.service.js';
import type { UpdateMeInput } from './user.validation.js';

export const updateMe: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: UpdateMeInput }>(res);
  sendResponse(res, 200, await userService.updateMe(getAuth(res).userId, body));
};
