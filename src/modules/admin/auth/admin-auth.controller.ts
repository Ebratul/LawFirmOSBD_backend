import type { RequestHandler } from 'express';
import { getAdmin, getValidated } from '../../../utils/request-context.js';
import { sendResponse } from '../../../utils/send-response.js';
import { clearAdminCookie, setAdminCookie } from '../../../utils/session-cookie.js';
import * as adminAuthService from './admin-auth.service.js';
import type { AdminCodeInput, AdminLoginInput } from './admin-auth.validation.js';

export const requestCode: RequestHandler = async (_req, res) => {
  await adminAuthService.requestCode(getValidated<{ body: AdminCodeInput }>(res).body);
  sendResponse(res, 202, { resendAfterSeconds: 60 });
};

export const login: RequestHandler = async (_req, res) => {
  setAdminCookie(res, await adminAuthService.login(getValidated<{ body: AdminLoginInput }>(res).body));
  sendResponse(res, 200, { signedIn: true });
};

export const getMe: RequestHandler = async (_req, res) => {
  sendResponse(res, 200, await adminAuthService.getMe(getAdmin(res)));
};

export const logout: RequestHandler = async (_req, res) => {
  await adminAuthService.logout(getAdmin(res));
  clearAdminCookie(res);
  res.status(204).end();
};
