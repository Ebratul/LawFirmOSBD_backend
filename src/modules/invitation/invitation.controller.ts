import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import { setSessionCookie } from '../../utils/session-cookie.js';
import * as invitationService from './invitation.service.js';
import type {
  AcceptInvitationInput,
  CreateInvitationInput,
  InvitationParams,
  LookupInvitationInput,
} from './invitation.validation.js';

export const listInvitations: RequestHandler = async (_req, res) => {
  sendResponse(res, 200, await invitationService.listInvitations(getAuth(res).firmId));
};

export const createInvitation: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: CreateInvitationInput }>(res);
  sendResponse(res, 201, await invitationService.createInvitation(getAuth(res), body));
};

export const revokeInvitation: RequestHandler = async (_req, res) => {
  const { params } = getValidated<{ params: InvitationParams }>(res);
  await invitationService.revokeInvitation(getAuth(res), params.invitationId);
  res.status(204).end();
};

export const lookupInvitation: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: LookupInvitationInput }>(res);
  sendResponse(res, 200, await invitationService.lookupInvitation(body.token));
};

export const acceptInvitation: RequestHandler = async (req, res) => {
  const { body } = getValidated<{ body: AcceptInvitationInput }>(res);
  setSessionCookie(res, await invitationService.acceptInvitation(body, req.get('user-agent')));
  sendResponse(res, 200, { signedIn: true });
};
