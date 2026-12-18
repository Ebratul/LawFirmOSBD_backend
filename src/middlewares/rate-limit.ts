import type { Request, RequestHandler, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppError } from '../utils/app-error.js';

interface LimitOptions {
  windowMinutes: number;
  limit: number;
  /** Defaults to the client IP address. */
  key?: (req: Request, res: Response) => string;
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
