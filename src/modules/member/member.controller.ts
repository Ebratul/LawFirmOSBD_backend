import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import * as memberService from './member.service.js';
import type { MemberParams, UpdateMemberInput } from './member.validation.js';

export const listMembers: RequestHandler = async (_req, res) => {
  sendResponse(res, 200, await memberService.listMembers(getAuth(res).firmId));
};

export const updateMember: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: MemberParams; body: UpdateMemberInput }>(res);
  sendResponse(res, 200, await memberService.updateMember(getAuth(res), params.memberId, body));
};
