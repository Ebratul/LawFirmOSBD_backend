import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requireFeature } from '../../middlewares/require-feature.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as noteController from './note.controller.js';
import { listNotesQuery, newNoteBody, noteBody, noteParams } from './note.validation.js';

const feature = requireFeature('COMMUNICATION');
const write = [requirePermission('note:write'), feature];

/** What was said on the phone or in a meeting. Privileged, so the accountant has no access. */
export const noteRouter = Router();

noteRouter.use(authenticate);
noteRouter.get('/', requirePermission('note:read'), feature, validateRequest({ query: listNotesQuery }), noteController.listNotes);
noteRouter.post('/', write, validateRequest({ body: newNoteBody }), noteController.createNote);
noteRouter.put('/:noteId', write, validateRequest({ params: noteParams, body: noteBody }), noteController.updateNote);
noteRouter.post('/:noteId/remove', write, validateRequest({ params: noteParams }), noteController.removeNote);
