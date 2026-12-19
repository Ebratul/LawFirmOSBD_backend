import type { Request, RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import { clearSessionCookie, setDeviceCookie, setSignedIn } from '../../utils/session-cookie.js';
import * as authService from './auth.service.js';
import type {
  LoginInput,
  RequestOtpInput,
  ResetPasswordInput,
  SessionParams,
  SignupInput,
  SwitchFirmInput,
  TwoStepInput,
} from './auth.validation.js';
import type { Browser } from './device.service.js';
import { endOtherSessions, endSession, listSessions, revokeSession } from './session.service.js';

export const browserOf = (req: Request): Browser => ({ userAgent: req.get('user-agent'), cookies: req.cookies });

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
  setSignedIn(res, await authService.signup(body, browserOf(req)));
  sendResponse(res, 201, { signedIn: true });
};

export const login: RequestHandler = async (req, res) => {
  const { body } = getValidated<{ body: LoginInput }>(res);
  const signedIn = await authService.login(body, browserOf(req));
  if (!signedIn) return sendResponse(res, 202, { signedIn: false, resendAfterSeconds: 60 });
  setSignedIn(res, signedIn);
  sendResponse(res, 200, { signedIn: true });
};

export const resetPassword: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: ResetPasswordInput }>(res);
  const { userId, deviceToken } = await authService.resetPassword(body);
  setDeviceCookie(res, userId, deviceToken);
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

export const setTwoStep: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: TwoStepInput }>(res);
  await authService.setTwoStep(getAuth(res), body);
  res.status(204).end();
};

export const listMySessions: RequestHandler = async (_req, res) => {
  sendResponse(res, 200, await listSessions(getAuth(res)));
};

export const endMySession: RequestHandler = async (_req, res) => {
  const { params } = getValidated<{ params: SessionParams }>(res);
  await endSession(getAuth(res), params.sessionId);
  res.status(204).end();
};

export const endMyOtherSessions: RequestHandler = async (_req, res) => {
  await endOtherSessions(getAuth(res));
  res.status(204).end();
};
