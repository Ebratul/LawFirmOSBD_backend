import type { RequestHandler } from 'express';
import { can, type Permission } from '../config/permissions.js';
import { AppError } from '../utils/app-error.js';
import { getAuth } from '../utils/request-context.js';

export function requirePermission(permission: Permission): RequestHandler {
  return (_req, res, next) => {
    if (!can(getAuth(res).role, permission)) {
      throw new AppError(403, 'FORBIDDEN', 'Your role does not allow this action');
    }
    next();
  };
}
