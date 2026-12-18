import { z } from 'zod';
import { DocumentCategory } from '../../generated/prisma/client.js';
import { pageQuerySchema } from '../../utils/pagination.js';
import { optionalId, searchSchema, textSchema } from '../../utils/text.js';
import { contentTypeOf } from './file-type.js';

const MAX_BYTES = 25 * 1024 * 1024;

export const documentParams = z.object({ documentId: z.uuid() });

const details = {
  title: textSchema(200, 2),
  category: z.enum(DocumentCategory),
  caseId: optionalId,
  clientId: optionalId,
};

const oneLink = {
  check: ({ caseId, clientId }: { caseId: string | null; clientId: string | null }) => !caseId || !clientId,
  error: { path: ['clientId'], message: 'Choose a case or a client. A case already has its client' },
};

export const documentBody = z.strictObject(details).refine(oneLink.check, oneLink.error);

export const uploadBody = z
  .strictObject({
    ...details,
    /** Decides the type. Only the last part of a path counts. */
    fileName: textSchema(1000)
      .transform((name) => name.replace(/\p{C}/gu, '').replace(/^.*[\\/]/, '').trim())
      .refine((name) => name.length <= 200 && contentTypeOf(name), 'Use a PDF, JPG, PNG, DOC or DOCX file'),
    size: z.number().int().min(1).max(MAX_BYTES),
  })
  .refine(oneLink.check, oneLink.error);

export const listDocumentsQuery = pageQuerySchema.extend({
  search: searchSchema,
  category: z.enum(DocumentCategory).optional(),
  /** Also finds documents of this client's cases. */
  clientId: z.uuid().optional(),
  caseId: z.uuid().optional(),
  archived: z.stringbool().default(false),
});

export const fileQuery = z.object({ download: z.stringbool().default(false) });

export type DocumentParams = z.infer<typeof documentParams>;
export type DocumentInput = z.infer<typeof documentBody>;
export type UploadInput = z.infer<typeof uploadBody>;
export type ListDocumentsQuery = z.infer<typeof listDocumentsQuery>;
export type FileQuery = z.infer<typeof fileQuery>;
