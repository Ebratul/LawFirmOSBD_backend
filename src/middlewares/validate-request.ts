import type { RequestHandler } from 'express';
import type { z } from 'zod';
import { AppError, type ErrorDetail } from '../utils/app-error.js';

export interface RequestSchemas {
  body?: z.ZodType;
  params?: z.ZodType;
  query?: z.ZodType;
}

/**
 * Validates request parts with Zod and stores the parsed output in `res.locals.validated`.
 * Controllers read from there, never from raw `req.body` / `req.query`
 * (in Express 5 `req.query` is a read-only getter, so it cannot be replaced).
 */
export function validateRequest(schemas: RequestSchemas): RequestHandler {
  return (req, res, next) => {
    const validated: Record<string, unknown> = {};
    const details: ErrorDetail[] = [];

    for (const part of ['body', 'params', 'query'] as const) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part]);
      if (result.success) {
        validated[part] = result.data;
      } else {
        for (const issue of result.error.issues) {
          details.push({ path: [part, ...issue.path].join('.'), message: issue.message });
        }
      }
    }

    if (details.length > 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', details);
    }
    res.locals.validated = validated;
    next();
  };
}
