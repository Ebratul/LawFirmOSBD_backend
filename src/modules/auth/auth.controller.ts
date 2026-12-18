import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import { clearSessionCookie, setSessionCookie } from '../../utils/session-cookie.js';
import * as authService from './auth.service.js';
import type {
  LoginInput,
  RequestOtpInput,
  ResetPasswordInput,
  SignupInput,
  SwitchFirmInput,
} from './auth.validation.js';
import { revokeSession } from './session.service.js';

export const requestSignupOtp: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: RequestOtpInput }>(res);
  await authService.requestSignupOtp(body.phone);
  sendResponse(res, 202, { resendAfterSeconds: 60 });
};

export const requestPasswordOtp: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: RequestOtpInput }>(res);
  await authService.requestPasswordOtp(body.phone);
  sendResponse(res, 202, { resendAfterSeconds: 60 });
};

export const signup: RequestHandler = async (req, res) => {
  const { body } = getValidated<{ body: SignupInput }>(res);
  setSessionCookie(res, await authService.signup(body, req.get('user-agent')));
  sendResponse(res, 201, { signedIn: true });
};

export const login: RequestHandler = async (req, res) => {
  const { body } = getValidated<{ body: LoginInput }>(res);
  setSessionCookie(res, await authService.login(body, req.get('user-agent')));
  sendResponse(res, 200, { signedIn: true });
};

export const resetPassword: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: ResetPasswordInput }>(res);
  await authService.resetPassword(body);
  res.status(204).end();
};

export const getMe: RequestHandler = async (_req, res) => {
  sendResponse(res, 200, await authService.getMe(getAuth(res)));
};

export const switchFirm: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: SwitchFirmInput }>(res);
  await authService.switchFirm(getAuth(res), body.firmId);
  res.status(204).end();
};

export const logout: RequestHandler = async (_req, res) => {
  await revokeSession(getAuth(res).sessionId);
  clearSessionCookie(res);
  res.status(204).end();
};
