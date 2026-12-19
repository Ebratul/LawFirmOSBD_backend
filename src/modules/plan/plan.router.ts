import { Router } from 'express';
import * as planController from './plan.controller.js';

/** Public: the landing page shows the prices to visitors. */
export const planRouter = Router();

planRouter.get('/', planController.getOffer);
