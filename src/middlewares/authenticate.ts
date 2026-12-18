import type { RequestHandler } from 'express';
import { findSession } from '../modules/auth/session.service.js';
import { SESSION_COOKIE } from '../utils/session-cookie.js';
import { AppError } from '../utils/app-error.js';

/**
 * Loads the session, its firm and the current role on every request,
 * so a removed member or a suspended firm loses access at once.
 */
export const authenticate: RequestHandler = async (req, res, next) => {
  const token: unknown = req.cookies[SESSION_COOKIE];
  const auth = typeof token === 'string' ? await findSession(token) : undefined;
  if (!auth) throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in');
  res.locals.auth = auth;
  next();
};
