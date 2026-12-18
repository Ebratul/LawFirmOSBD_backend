import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import * as clientService from './client.service.js';
import type { ClientInput, ClientParams, ListClientsQuery } from './client.validation.js';

export const listClients: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: ListClientsQuery }>(res);
  const { items, total } = await clientService.listClients(getAuth(res).firmId, query);
  sendResponse(res, 200, items, { page: query.page, limit: query.limit, total });
};

export const getClient: RequestHandler = async (_req, res) => {
  const { params } = getValidated<{ params: ClientParams }>(res);
  sendResponse(res, 200, await clientService.getClient(getAuth(res).firmId, params.clientId));
};

export const createClient: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: ClientInput }>(res);
  sendResponse(res, 201, await clientService.createClient(getAuth(res), body));
};

export const updateClient: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: ClientParams; body: ClientInput }>(res);
  await clientService.updateClient(getAuth(res), params.clientId, body);
  res.status(204).end();
};

const setArchived =
  (archived: boolean): RequestHandler =>
  async (_req, res) => {
    const { params } = getValidated<{ params: ClientParams }>(res);
    await clientService.setArchived(getAuth(res), params.clientId, archived);
    res.status(204).end();
  };
export const archiveClient = setArchived(true);
export const restoreClient = setArchived(false);
