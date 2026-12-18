import type { CookieOptions, Response } from 'express';
import { env } from '../config/env.js';

export const SESSION_COOKIE = 'lfos_session';
export const SESSION_DAYS = 14;

export const ADMIN_COOKIE = 'lfos_admin';
/** One working day. */
export const ADMIN_SESSION_HOURS = 10;

const HOUR_MS = 60 * 60 * 1000;

const options: CookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
};

export function setAdminCookie(res: Response, token: string): void {
  res.cookie(ADMIN_COOKIE, token, { ...options, maxAge: ADMIN_SESSION_HOURS * HOUR_MS });
}

export function clearAdminCookie(res: Response): void {
  res.clearCookie(ADMIN_COOKIE, options);
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, { ...options, maxAge: SESSION_DAYS * 24 * HOUR_MS });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, options);
}
