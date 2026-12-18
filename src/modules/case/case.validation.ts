import { z } from 'zod';
import { DISTRICTS } from '../../config/districts.js';
import { CaseCategory, CaseOutcome, CaseStatus, CourtLevel, PartyRole } from '../../generated/prisma/client.js';
import { courtDateSchema, todayInDhaka } from '../../utils/dhaka-time.js';
import { pageQuerySchema } from '../../utils/pagination.js';
import { toLatinDigits } from '../../utils/phone.js';
import { optionalText, searchSchema, textSchema } from '../../utils/text.js';

export const caseParams = z.object({ caseId: z.uuid() });

const pastDate = courtDateSchema.refine((date) => date <= todayInDhaka(), 'This date is in the future');

export const caseBody = z
  .strictObject({
    clientId: z.uuid(),
    clientRole: z.enum(PartyRole),
    opposingParty: textSchema(200, 2),
    category: z.enum(CaseCategory),
    caseType: optionalText(80),
    number: optionalText(40).transform((value) => value && toLatinDigits(value)),
    year: z
      .int()
      .min(1900)
      .max(2100)
      .nullish()
      .transform((value) => value ?? null),
    courtLevel: z.enum(CourtLevel),
    courtName: optionalText(150),
    district: z
      .enum(DISTRICTS)
      .nullish()
      .transform((value) => value ?? null),
    lawSections: optionalText(300),
    filedOn: pastDate.nullish().transform((value) => value ?? null),
    responsibleId: z
      .uuid()
      .nullish()
      .transform((value) => value ?? null),
    note: optionalText(5000),
  })
  .superRefine(({ courtLevel, district, number, year }, ctx) => {
    const supreme = courtLevel === 'APPELLATE_DIVISION' || courtLevel === 'HIGH_COURT_DIVISION';
    if (supreme && district) ctx.addIssue({ code: 'custom', path: ['district'], message: 'The Supreme Court has no district' });
    if (!supreme && !district) ctx.addIssue({ code: 'custom', path: ['district'], message: 'Choose a district' });
    if (number && !year) ctx.addIssue({ code: 'custom', path: ['year'], message: 'Enter the year of the case number' });
  });

export const closeCaseBody = z.strictObject({
  outcome: z.enum(CaseOutcome),
  closedOn: pastDate,
  closingNote: optionalText(2000),
});

export const listCasesQuery = pageQuerySchema.extend({
  search: searchSchema,
  status: z.enum(CaseStatus).optional(),
  category: z.enum(CaseCategory).optional(),
  clientId: z.uuid().optional(),
  responsibleId: z.uuid().optional(),
  /** Open cases without a next date. These are the ones a lawyer can forget. */
  undated: z.stringbool().default(false),
});

export type CaseParams = z.infer<typeof caseParams>;
export type CaseInput = z.infer<typeof caseBody>;
export type CloseCaseInput = z.infer<typeof closeCaseBody>;
export type ListCasesQuery = z.infer<typeof listCasesQuery>;
