import type { Response } from 'express';
import type { MemberRole } from '../generated/prisma/client.js';

export interface AuthContext {
  sessionId: string;
  userId: string;
  firmId: string;
  role: MemberRole;
}

/** The signed-in person and firm. Only valid after `authenticate`. */
export function getAuth(res: Response): AuthContext {
  const auth = res.locals.auth as AuthContext | undefined;
  if (!auth) throw new Error('getAuth() used on a route without authenticate');
  return auth;
}

export interface AdminContext {
  sessionId: string;
  adminId: string;
}

/** The signed-in Super Admin. Only valid after `authenticateAdmin`. */
export function getAdmin(res: Response): AdminContext {
  const admin = res.locals.admin as AdminContext | undefined;
  if (!admin) throw new Error('getAdmin() used on a route without authenticateAdmin');
  return admin;
}

/** Parsed input from `validateRequest`. */
export function getValidated<T>(res: Response): T {
  return res.locals.validated as T;
}
