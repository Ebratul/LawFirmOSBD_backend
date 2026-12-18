import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requireFeature } from '../../middlewares/require-feature.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as clientController from './client.controller.js';
import { clientBody, clientParams, listClientsQuery } from './client.validation.js';

const read = [requirePermission('client:read'), requireFeature('CLIENTS')];
const write = [requirePermission('client:write'), requireFeature('CLIENTS')];
const params = validateRequest({ params: clientParams });

export const clientRouter = Router();

clientRouter.use(authenticate);
clientRouter.get('/', read, validateRequest({ query: listClientsQuery }), clientController.listClients);
clientRouter.post('/', write, validateRequest({ body: clientBody }), clientController.createClient);
clientRouter.get('/:clientId', read, params, clientController.getClient);
clientRouter.put('/:clientId', write, validateRequest({ params: clientParams, body: clientBody }), clientController.updateClient);
clientRouter.post('/:clientId/archive', write, params, clientController.archiveClient);
clientRouter.post('/:clientId/restore', write, params, clientController.restoreClient);
