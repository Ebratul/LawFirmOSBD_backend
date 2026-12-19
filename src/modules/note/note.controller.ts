import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import * as noteService from './note.service.js';
import type { ListNotesQuery, NewNoteInput, NoteInput, NoteParams } from './note.validation.js';

export const listNotes: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: ListNotesQuery }>(res);
  const { items, total } = await noteService.listNotes(getAuth(res).firmId, query);
  sendResponse(res, 200, items, { page: query.page, limit: query.limit, total });
};

export const createNote: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: NewNoteInput }>(res);
  sendResponse(res, 201, await noteService.createNote(getAuth(res), body));
};

export const updateNote: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: NoteParams; body: NoteInput }>(res);
  await noteService.updateNote(getAuth(res), params.noteId, body);
  res.status(204).end();
};

export const removeNote: RequestHandler = async (_req, res) => {
  const { params } = getValidated<{ params: NoteParams }>(res);
  await noteService.removeNote(getAuth(res), params.noteId);
  res.status(204).end();
};
