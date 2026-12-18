import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { validateRequest } from '../../middlewares/validate-request.js';
import * as userController from './user.controller.js';
import { updateMeBody } from './user.validation.js';

export const userRouter = Router();

userRouter.patch('/me', authenticate, validateRequest({ body: updateMeBody }), userController.updateMe);
