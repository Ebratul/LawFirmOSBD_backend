import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { requireFeature } from '../../middlewares/require-feature.js';
import { requirePermission } from '../../middlewares/require-permission.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as taskController from './task.controller.js';
import { listTasksQuery, taskBody, taskParams, taskStatusBody } from './task.validation.js';

const read = [requirePermission('task:read'), requireFeature('TASKS')];
const write = [requirePermission('task:write'), requireFeature('TASKS')];

export const taskRouter = Router();

taskRouter.use(authenticate);
taskRouter.get('/', read, validateRequest({ query: listTasksQuery }), taskController.listTasks);
taskRouter.post('/', write, validateRequest({ body: taskBody }), taskController.createTask);
taskRouter.put('/:taskId', write, validateRequest({ params: taskParams, body: taskBody }), taskController.updateTask);
taskRouter.put('/:taskId/status', write, validateRequest({ params: taskParams, body: taskStatusBody }), taskController.setTaskStatus);
