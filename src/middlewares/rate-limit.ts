import type { Request, RequestHandler, Response } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { AppError } from '../utils/app-error.js';
import { hashToken } from '../utils/crypto.js';
import { getAuth } from '../utils/request-context.js';
import { ADMIN_COOKIE, SESSION_COOKIE } from '../utils/session-cookie.js';

interface LimitOptions {
  windowMinutes: number;
  limit: number;
  /** Defaults to the client IP address. */
  key?: (req: Request, res: Response) => string | Promise<string>;
  onlyFailures?: boolean;
}

/** Counts are kept in memory, so use a shared store before running more than one API instance. */
export function limitRequests({ windowMinutes, limit, key, onlyFailures }: LimitOptions): RequestHandler {
  return rateLimit({
    windowMs: windowMinutes * 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skipSuccessfulRequests: onlyFailures ?? false,
    skip: (req) => req.app.get('rate limits') === false,
    ...(key && { keyGenerator: key }),
    handler: (_req, _res, next) => {
      next(new AppError(429, 'RATE_LIMITED', 'Too many requests, please try again later'));
    },
  });
}

/** For a signed-in person who must type the password again. Call it once for each router, after `authenticate`. */
export const limitPasswords = (): RequestHandler =>
  limitRequests({ windowMinutes: 15, limit: 10, onlyFailures: true, key: (_req, res) => getAuth(res).userId });

/** One signed-in browser, or the address of a visitor who is not signed in. */
export function browserKey(req: Request): string {
  const cookies = req.cookies as Record<string, unknown>;
  const token = cookies[SESSION_COOKIE] ?? cookies[ADMIN_COOKIE];
  return typeof token === 'string' ? hashToken(token) : ipKeyGenerator(req.ip ?? '');
}
