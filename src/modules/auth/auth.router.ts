import { Router, type Response } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { limitRequests } from '../../middlewares/rate-limit.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import { getAuth, getValidated } from '../../utils/request-context.js';
import * as authController from './auth.controller.js';
import { knownDevice } from './auth.service.js';
import {
  loginBody,
  requestOtpBody,
  resetPasswordBody,
  sessionParams,
  signupBody,
  switchFirmBody,
  twoStepBody,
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
    // A known browser counts for itself. Otherwise a stranger's wrong passwords would keep the owner out.
    key: async (req, res: Response) => {
      const { phone } = getValidated<{ body: LoginInput }>(res).body;
      return (await knownDevice(phone, authController.browserOf(req))) ?? phone;
    },
  });
  const passwordLimit = limitRequests({
    windowMinutes: 15,
    limit: 10,
    onlyFailures: true,
    key: (_req, res: Response) => getAuth(res).userId,
  });

  const otp = [otpLimit, validateRequest({ body: requestOtpBody })];
  router.post('/signup/otp', ...otp, authController.requestSignupOtp);
  router.post('/password/otp', ...otp, authController.requestPasswordOtp);
  router.post('/signup', codeLimit, validateRequest({ body: signupBody }), authController.signup);
  router.post('/password/reset', codeLimit, validateRequest({ body: resetPasswordBody }), authController.resetPassword);
  router.post('/login', loginIpLimit, validateRequest({ body: loginBody }), loginPhoneLimit, authController.login);

  router.get('/me', authenticate, authController.getMe);
  router.post('/switch-firm', authenticate, validateRequest({ body: switchFirmBody }), authController.switchFirm);
  router.put('/two-step', authenticate, passwordLimit, validateRequest({ body: twoStepBody }), authController.setTwoStep);
  router.get('/sessions', authenticate, authController.listMySessions);
  router.post('/sessions/end-others', authenticate, authController.endMyOtherSessions);
  router.delete('/sessions/:sessionId', authenticate, validateRequest({ params: sessionParams }), authController.endMySession);
  router.post('/logout', authenticate, authController.logout);

  return router;
}
