import { z } from 'zod';

/** The name goes into SMS to numbers the firm chooses. A web address there would make us send a stranger's link. */
const WEB_ADDRESS = /www\.|:\/\/|[\p{L}\d]\.(com|net|org|info|xyz|top|site|online|shop|link|club|live|app|io|co|me|ly|bd|in)(?![\p{L}\d])/iu;

export const firmNameSchema = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .refine((name) => !/\p{Cc}/u.test(name) && !WEB_ADDRESS.test(name), 'Leave out web addresses');

export const requestDeletionBody = z.strictObject({
  password: z.string().min(1).max(128),
  /** Typed by hand, so that nobody does this by accident. */
  firmName: z.string().trim().max(120),
});
export type RequestDeletionInput = z.infer<typeof requestDeletionBody>;

export const updateFirmBody = z.strictObject({ name: firmNameSchema });
export type UpdateFirmInput = z.infer<typeof updateFirmBody>;
