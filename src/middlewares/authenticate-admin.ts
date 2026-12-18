import type { RequestHandler } from 'express';
import { findAdminSession } from '../modules/admin/auth/admin-auth.service.js';
import { AppError } from '../utils/app-error.js';
import { ADMIN_COOKIE } from '../utils/session-cookie.js';

/** A firm's session never passes here: the cookie and the table are both different. */
export const authenticateAdmin: RequestHandler = async (req, res, next) => {
  const token: unknown = req.cookies[ADMIN_COOKIE];
  const admin = typeof token === 'string' ? await findAdminSession(token) : undefined;
  if (!admin) throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in');
  res.locals.admin = admin;
  next();
};
