import { z } from 'zod';
import { pageQuerySchema } from '../../utils/pagination.js';

export const settingsBody = z.strictObject({ enabled: z.boolean() });
export const listQuery = pageQuerySchema;

export type SettingsInput = z.infer<typeof settingsBody>;
export type ListQuery = z.infer<typeof listQuery>;
