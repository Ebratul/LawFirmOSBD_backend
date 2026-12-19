import { z } from 'zod';

/**
 * Text typed by a person. `normalize` matters for Bangla: letters such as য় can be typed in two ways
 * that look the same, and a search would miss one of them.
 */
export const textSchema = (max: number, min = 1) => z.string().normalize().trim().min(min).max(max);

/** An empty field and a missing one are both saved as null. */
export const optionalText = (max: number) =>
  z
    .string()
    .normalize()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

/** An id that may be left out. */
export const optionalId = z
  .uuid()
  .nullish()
  .transform((value) => value ?? null);

/** For a record of one case, or of one client when there is no case. */
export const oneLink = {
  check: ({ caseId, clientId }: { caseId: string | null; clientId: string | null }) => !caseId !== !clientId,
  error: { path: ['caseId'], message: 'Give a case or a client, not both' },
};

export const searchSchema = textSchema(100, 0).optional();
