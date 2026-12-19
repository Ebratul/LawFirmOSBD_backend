import { z } from 'zod';
import { pageQuerySchema } from '../../utils/pagination.js';
import { oneLink, optionalId, textSchema } from '../../utils/text.js';

const MAX_TEXT = 500;

/** Filled in by the sender's form. Keep in step with `src/lib/sms.ts` in the frontend. */
const BLANKS = ['{নাম}', '{মামলা}', '{তারিখ}', '{name}', '{case}', '{date}'];
const blanksIn = (text: string): string[] => text.match(/\{[^{}]*\}/g) ?? [];

export const messageBody = z
  .strictObject({
    caseId: optionalId,
    clientId: optionalId,
    /** A new one for each message. Sending it again returns the first result. */
    requestId: z.uuid(),
    text: textSchema(MAX_TEXT, 2).refine((text) => blanksIn(text).length === 0, 'Fill in the blanks first'),
  })
  .refine(oneLink.check, oneLink.error);

export const listMessagesQuery = pageQuerySchema.extend({ clientId: z.uuid().optional(), caseId: z.uuid().optional() });

export const templateParams = z.object({ templateId: z.uuid() });
export const templateBody = z.strictObject({
  title: textSchema(80, 2),
  text: textSchema(MAX_TEXT, 2).refine(
    (text) => blanksIn(text).every((blank) => BLANKS.includes(blank)),
    `Use only ${BLANKS.join(', ')}`,
  ),
});

export type MessageInput = z.infer<typeof messageBody>;
export type ListMessagesQuery = z.infer<typeof listMessagesQuery>;
export type TemplateParams = z.infer<typeof templateParams>;
export type TemplateInput = z.infer<typeof templateBody>;
