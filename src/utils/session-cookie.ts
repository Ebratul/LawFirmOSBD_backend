import type { CookieOptions, Response } from 'express';
import { env } from '../config/env.js';
import { hashToken } from './crypto.js';

export const SESSION_COOKIE = 'lfos_session';
export const SESSION_DAYS = 14;

export const DEVICE_DAYS = 90;

/** One for each person, because people in a chamber share a computer. */
export const deviceCookie = (userId: string): string => `lfos_device_${hashToken(userId).slice(0, 16)}`;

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

export interface SignedIn {
  userId: string;
  token: string;
  /** Only when this browser becomes a known device. */
  deviceToken?: string;
}

export function setSignedIn(res: Response, { userId, token, deviceToken }: SignedIn): void {
  res.cookie(SESSION_COOKIE, token, { ...options, maxAge: SESSION_DAYS * 24 * HOUR_MS });
  if (deviceToken) setDeviceCookie(res, userId, deviceToken);
}

export function setDeviceCookie(res: Response, userId: string, token: string): void {
  res.cookie(deviceCookie(userId), token, { ...options, maxAge: DEVICE_DAYS * 24 * HOUR_MS });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, options);
}
