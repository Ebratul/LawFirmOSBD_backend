import { z } from 'zod';

export const startExportBody = z.strictObject({ password: z.string().min(1).max(128) });
export type StartExportInput = z.infer<typeof startExportBody>;

export const partParams = z.object({ part: z.coerce.number().int().min(1).max(10_000) });
export type PartParams = z.infer<typeof partParams>;
