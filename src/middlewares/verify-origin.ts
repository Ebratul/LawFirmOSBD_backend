import type { RequestHandler } from 'express';
import { env } from '../config/env.js';
import { AppError } from '../utils/app-error.js';
import { ADMIN_COOKIE, SESSION_COOKIE } from '../utils/session-cookie.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** CSRF protection, together with the SameSite cookie. Browsers always send Origin on these methods. */
export const verifyOrigin: RequestHandler = (req, _res, next) => {
  if (!SAFE_METHODS.has(req.method)) {
    const origin = req.get('origin');
    const allowed = origin
      ? env.CORS_ORIGINS.includes(origin)
      : req.cookies[SESSION_COOKIE] === undefined && req.cookies[ADMIN_COOKIE] === undefined;
    if (!allowed) throw new AppError(403, 'ORIGIN_NOT_ALLOWED', 'Request origin is not allowed');
  }
  next();
};
