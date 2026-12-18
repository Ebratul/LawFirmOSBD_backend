import type { RequestHandler } from 'express';
import { getAuth, getValidated } from '../../utils/request-context.js';
import { sendResponse } from '../../utils/send-response.js';
import * as taskService from './task.service.js';
import type { ListTasksQuery, TaskInput, TaskParams, TaskStatusInput } from './task.validation.js';

export const listTasks: RequestHandler = async (_req, res) => {
  const { query } = getValidated<{ query: ListTasksQuery }>(res);
  const { items, total } = await taskService.listTasks(getAuth(res).firmId, query);
  sendResponse(res, 200, items, { page: query.page, limit: query.limit, total });
};

export const createTask: RequestHandler = async (_req, res) => {
  const { body } = getValidated<{ body: TaskInput }>(res);
  sendResponse(res, 201, await taskService.createTask(getAuth(res), body));
};

export const updateTask: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: TaskParams; body: TaskInput }>(res);
  await taskService.updateTask(getAuth(res), params.taskId, body);
  res.status(204).end();
};

export const setTaskStatus: RequestHandler = async (_req, res) => {
  const { params, body } = getValidated<{ params: TaskParams; body: TaskStatusInput }>(res);
  await taskService.setTaskStatus(getAuth(res), params.taskId, body.status);
  res.status(204).end();
};
