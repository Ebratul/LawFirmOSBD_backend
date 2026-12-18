import { Router, type Response } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { limitRequests } from '../../middlewares/rate-limit.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import { getValidated } from '../../utils/request-context.js';
import * as authController from './auth.controller.js';
import {
  loginBody,
  requestOtpBody,
  resetPasswordBody,
  signupBody,
  switchFirmBody,
  type LoginInput,
} from './auth.validation.js';

/** A factory, so each app instance has its own rate-limit counters. */
export function createAuthRouter(): Router {
  const router = Router();

  const otpLimit = limitRequests({ windowMinutes: 60, limit: 20 });
  const codeLimit = limitRequests({ windowMinutes: 15, limit: 30, onlyFailures: true });
  const loginIpLimit = limitRequests({ windowMinutes: 15, limit: 50, onlyFailures: true });
  const loginPhoneLimit = limitRequests({
    windowMinutes: 15,
    limit: 10,
    onlyFailures: true,
    key: (_req, res: Response) => getValidated<{ body: LoginInput }>(res).body.phone,
  });

  const otp = [otpLimit, validateRequest({ body: requestOtpBody })];
  router.post('/signup/otp', ...otp, authController.requestSignupOtp);
  router.post('/password/otp', ...otp, authController.requestPasswordOtp);
  router.post('/signup', codeLimit, validateRequest({ body: signupBody }), authController.signup);
  router.post('/password/reset', codeLimit, validateRequest({ body: resetPasswordBody }), authController.resetPassword);
  router.post('/login', loginIpLimit, validateRequest({ body: loginBody }), loginPhoneLimit, authController.login);

  router.get('/me', authenticate, authController.getMe);
  router.post('/switch-firm', authenticate, validateRequest({ body: switchFirmBody }), authController.switchFirm);
  router.post('/logout', authenticate, authController.logout);

  return router;
}
