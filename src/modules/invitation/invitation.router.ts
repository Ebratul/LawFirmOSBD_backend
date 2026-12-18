import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { limitRequests } from '../../middlewares/rate-limit.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as invitationController from './invitation.controller.js';
import {
  acceptInvitationBody,
  createInvitationBody,
  invitationParams,
  lookupInvitationBody,
} from './invitation.validation.js';

/** A factory, so each app instance has its own rate-limit counters. */
export function createInvitationRouter(): Router {
  const router = Router();

  // Public: the token in the SMS link is the proof. Sent in the body, so API request logs never contain it.
  const publicLimit = limitRequests({ windowMinutes: 15, limit: 30, onlyFailures: true });
  router.post('/lookup', publicLimit, validateRequest({ body: lookupInvitationBody }), invitationController.lookupInvitation);
  router.post('/accept', publicLimit, validateRequest({ body: acceptInvitationBody }), invitationController.acceptInvitation);

  router.use(authenticate, requirePermission('member:manage'));
  router.get('/', invitationController.listInvitations);
  // Each invitation sends an SMS to a number the sender chooses.
  router.post(
    '/',
    limitRequests({ windowMinutes: 60, limit: 30 }),
    validateRequest({ body: createInvitationBody }),
    invitationController.createInvitation,
  );
  router.delete('/:invitationId', validateRequest({ params: invitationParams }), invitationController.revokeInvitation);

  return router;
}
