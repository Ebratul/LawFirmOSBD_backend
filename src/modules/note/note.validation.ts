import { z } from 'zod';
import { NoteKind } from '../../generated/prisma/client.js';
import { courtDateSchema, todayInDhaka } from '../../utils/dhaka-time.js';
import { pageQuerySchema } from '../../utils/pagination.js';
import { oneLink, optionalId, searchSchema, textSchema } from '../../utils/text.js';

const details = {
  kind: z.enum(NoteKind),
  happenedOn: courtDateSchema.refine((day) => day <= todayInDhaka(), 'This day has not come yet'),
  text: textSchema(5000, 2),
};

export const noteParams = z.object({ noteId: z.uuid() });
export const newNoteBody = z.strictObject({ caseId: optionalId, clientId: optionalId, ...details }).refine(oneLink.check, oneLink.error);
export const noteBody = z.strictObject(details);
export const listNotesQuery = pageQuerySchema.extend({
  clientId: z.uuid().optional(),
  caseId: z.uuid().optional(),
  search: searchSchema,
});

export type NoteParams = z.infer<typeof noteParams>;
export type NewNoteInput = z.infer<typeof newNoteBody>;
export type NoteInput = z.infer<typeof noteBody>;
export type ListNotesQuery = z.infer<typeof listNotesQuery>;
