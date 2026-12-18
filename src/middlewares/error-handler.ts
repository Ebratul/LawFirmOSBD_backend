import type { ErrorRequestHandler } from 'express';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/app-error.js';

/** body-parser raises its own errors for malformed or oversized JSON. */
function fromBodyParser(error: unknown): AppError | undefined {
  if (!(error instanceof Error) || !('type' in error)) return undefined;
  if (error.type === 'entity.parse.failed') {
    return new AppError(400, 'INVALID_JSON', 'Request body is not valid JSON');
  }
  if (error.type === 'entity.too.large') {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  }
  return undefined;
}

// Express identifies error handlers by their four parameters, so `_next` must stay.
export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  const known = error instanceof AppError ? error : fromBodyParser(error);
  if (!known) {
    logger.error({ err: error, requestId: req.id }, 'Unhandled error');
  }
  const safe = known ?? new AppError(500, 'INTERNAL_ERROR', 'Something went wrong');

  res.status(safe.statusCode).json({
    success: false,
    error: {
      code: safe.code,
      message: safe.message,
      ...(safe.details && { details: safe.details }),
      requestId: req.id,
    },
  });
};
