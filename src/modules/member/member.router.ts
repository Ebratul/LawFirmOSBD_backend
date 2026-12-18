import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as memberController from './member.controller.js';
import { memberParams, updateMemberBody } from './member.validation.js';

export const memberRouter = Router();

memberRouter.use(authenticate);
memberRouter.get('/', requirePermission('member:read'), memberController.listMembers);
memberRouter.patch(
  '/:memberId',
  requirePermission('member:manage'),
  validateRequest({ params: memberParams, body: updateMemberBody }),
  memberController.updateMember,
);
