import { z } from 'zod';
import { pageQuerySchema } from '../../utils/pagination.js';

export const listActivityQuery = pageQuerySchema;
export type ListActivityQuery = z.infer<typeof listActivityQuery>;
