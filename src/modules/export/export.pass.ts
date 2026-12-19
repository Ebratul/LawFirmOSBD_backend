import { createHmac } from 'node:crypto';
import type { RequestHandler, Response } from 'express';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';
import { safeEqual } from '../../utils/crypto.js';
import { getAuth } from '../../utils/request-context.js';

const COOKIE = 'lfos_export';
const PASS_MINUTES = 60;

const sign = (sessionId: string, until: string): string =>
  createHmac('sha256', env.APP_SECRET).update(`export:${sessionId}:${until}`).digest('hex');

/** The password was given a moment ago. Downloads are plain links, which cannot carry it, so this cookie does. */
export function givePass(res: Response): void {
  const until = String(Date.now() + PASS_MINUTES * 60_000);
  res.cookie(COOKIE, `${until}.${sign(getAuth(res).sessionId, until)}`, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/v1/firm/export',
    maxAge: PASS_MINUTES * 60_000,
  });
}

export const requirePass: RequestHandler = (req, res, next) => {
  const [until = '', signature = ''] = String(req.cookies[COOKIE] ?? '').split('.');
  if (!safeEqual(signature, sign(getAuth(res).sessionId, until)) || Number(until) < Date.now()) {
    throw new AppError(403, 'EXPORT_PASS_NEEDED', 'Give your password again to download');
  }
  next();
};
