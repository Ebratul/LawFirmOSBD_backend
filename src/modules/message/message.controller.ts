import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import * as messageService from './message.service.js';
import type { ListMessagesQuery, MessageInput, TemplateInput, TemplateParams } from './message.validation.js';
import * as templateService from './template.service.js';

export const listMessages: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: ListMessagesQuery }>(res);
  const { items, total } = await messageService.listMessages(getAuth(res).firmId, query);
  sendResponse(res, 200, items, { page: query.page, limit: query.limit, total });
};

export const sendMessage: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: MessageInput }>(res);
  sendResponse(res, 201, await messageService.sendMessage(getAuth(res), body));
};

export const listTemplates: RequestHandler = async (_req, res) => {
  sendResponse(res, 200, await templateService.listTemplates(getAuth(res).firmId));
};

export const createTemplate: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: TemplateInput }>(res);
  sendResponse(res, 201, await templateService.createTemplate(getAuth(res), body));
};

export const updateTemplate: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: TemplateParams; body: TemplateInput }>(res);
  await templateService.updateTemplate(getAuth(res), params.templateId, body);
  res.status(204).end();
};

export const removeTemplate: RequestHandler = async (_req, res) => {
  const { params } = getValidated<{ params: TemplateParams }>(res);
  await templateService.removeTemplate(getAuth(res), params.templateId);
  res.status(204).end();
};
