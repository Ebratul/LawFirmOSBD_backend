import type { RequestHandler } from 'express';
import { AppError } from '../utils/app-error.js';

export const notFound: RequestHandler = () => {
  throw new AppError(404, 'ROUTE_NOT_FOUND', 'The requested route does not exist');
};
