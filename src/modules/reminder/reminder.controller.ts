import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import * as reminderService from './reminder.service.js';
import type { ListQuery, SettingsInput } from './reminder.validation.js';

export const getSettings: RequestHandler = async (_req, res) => {
  sendResponse(res, 200, await reminderService.getSettings(getAuth(res).firmId));
};

export const updateSettings: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: SettingsInput }>(res);
  await reminderService.setEnabled(getAuth(res), body.enabled);
  res.status(204).end();
};

export const listTomorrow: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: ListQuery }>(res);
  const { items, total } = await reminderService.listTomorrow(getAuth(res).firmId, query);
  sendResponse(res, 200, items, { ...query, total });
};

export const listMessages: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: ListQuery }>(res);
  const { items, total } = await reminderService.listMessages(getAuth(res).firmId, query);
  sendResponse(res, 200, items, { ...query, total });
};
