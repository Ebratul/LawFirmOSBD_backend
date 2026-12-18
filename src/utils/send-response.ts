import type { Response } from 'express';

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
}

/** Every successful response uses this envelope. See docs/api-contract.md. */
export function sendResponse<T>(res: Response, statusCode: number, data: T, meta?: PageMeta): void {
  res.status(statusCode).json({ success: true, data, ...(meta && { meta }) });
}
