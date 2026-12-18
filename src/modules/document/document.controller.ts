import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import * as documentService from './document.service.js';
import type { DocumentInput, DocumentParams, FileQuery, ListDocumentsQuery, UploadInput } from './document.validation.js';

export const listDocuments: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: ListDocumentsQuery }>(res);
  const { items, total } = await documentService.listDocuments(getAuth(res).firmId, query);
  sendResponse(res, 200, items, { page: query.page, limit: query.limit, total });
};

export const startUpload: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: UploadInput }>(res);
  sendResponse(res, 201, await documentService.startUpload(getAuth(res), body));
};

export const finishUpload: RequestHandler = async (_req, res) => {
  const { params } = getValidated<{ params: DocumentParams }>(res);
  await documentService.finishUpload(getAuth(res), params.documentId);
  res.status(204).end();
};

export const openFile: RequestHandler = async (_req, res) => {
  const { params, query } = getValidated<{ params: DocumentParams; query: FileQuery }>(res);
  const url = await documentService.getFileLink(getAuth(res).firmId, params.documentId, query.download);
  res.set('Cache-Control', 'no-store').redirect(302, url);
};

export const updateDocument: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: DocumentParams; body: DocumentInput }>(res);
  await documentService.updateDocument(getAuth(res), params.documentId, body);
  res.status(204).end();
};

const setArchived =
  (archived: boolean): RequestHandler =>
  async (_req, res) => {
    const { params } = getValidated<{ params: DocumentParams }>(res);
    await documentService.setArchived(getAuth(res), params.documentId, archived);
    res.status(204).end();
  };

export const archiveDocument = setArchived(true);
export const restoreDocument = setArchived(false);
