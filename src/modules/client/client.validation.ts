import { z } from 'zod';
import { ClientType } from '../../generated/prisma/client.js';
import { pageQuerySchema } from '../../utils/pagination.js';
import { phoneSchema } from '../../utils/phone.js';
import { optionalText, searchSchema, textSchema } from '../../utils/text.js';

export const clientParams = z.object({ clientId: z.uuid() });

export const clientBody = z.strictObject({
  type: z.enum(ClientType),
  name: textSchema(150, 2),
  phone: phoneSchema.nullish().transform((value) => value ?? null),
  contactName: optionalText(150),
  address: optionalText(300),
  note: optionalText(2000),
  /** Left as it is when missing. A new client gets reminders. */
  smsAllowed: z.boolean().optional(),
});

export const listClientsQuery = pageQuerySchema.extend({
  search: searchSchema,
  archived: z.stringbool().default(false),
});

export type ClientParams = z.infer<typeof clientParams>;
export type ClientInput = z.infer<typeof clientBody>;
export type ListClientsQuery = z.infer<typeof listClientsQuery>;
