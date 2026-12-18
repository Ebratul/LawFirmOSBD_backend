import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requireFeature } from '../../middlewares/require-feature.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as documentController from './document.controller.js';
import { documentBody, documentParams, fileQuery, listDocumentsQuery, uploadBody } from './document.validation.js';

const read = [requirePermission('document:read'), requireFeature('DOCUMENTS')];
const write = [requirePermission('document:write'), requireFeature('DOCUMENTS')];
const params = validateRequest({ params: documentParams });

export const documentRouter = Router();

documentRouter.use(authenticate);
documentRouter.get('/', read, validateRequest({ query: listDocumentsQuery }), documentController.listDocuments);
documentRouter.post('/', write, validateRequest({ body: uploadBody }), documentController.startUpload);
documentRouter.post('/:documentId/finish', write, params, documentController.finishUpload);
documentRouter.get('/:documentId/file', read, validateRequest({ params: documentParams, query: fileQuery }), documentController.openFile);
documentRouter.put('/:documentId', write, validateRequest({ params: documentParams, body: documentBody }), documentController.updateDocument);
documentRouter.post('/:documentId/archive', write, params, documentController.archiveDocument);
documentRouter.post('/:documentId/restore', write, params, documentController.restoreDocument);
