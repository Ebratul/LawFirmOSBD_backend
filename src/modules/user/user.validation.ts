import { z } from 'zod';

export const nameSchema = z.string().trim().min(2).max(100);
export const passwordSchema = z.string().min(10).max(128);

export const updateMeBody = z.strictObject({ name: nameSchema });
export type UpdateMeInput = z.infer<typeof updateMeBody>;
