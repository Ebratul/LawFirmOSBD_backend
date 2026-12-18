import { z } from 'zod';
import { pageQuerySchema } from '../../../utils/pagination.js';

export const listAuditQuery = pageQuerySchema.extend({ firmId: z.uuid().optional() });
export type ListAuditQuery = z.infer<typeof listAuditQuery>;
