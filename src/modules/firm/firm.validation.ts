import { z } from 'zod';

export const firmNameSchema = z.string().trim().min(2).max(120);

export const updateFirmBody = z.strictObject({ name: firmNameSchema });
export type UpdateFirmInput = z.infer<typeof updateFirmBody>;
