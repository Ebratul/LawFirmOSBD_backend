import { z } from 'zod';
import { TaskStatus } from '../../generated/prisma/client.js';
import { courtDateSchema } from '../../utils/dhaka-time.js';
import { pageQuerySchema } from '../../utils/pagination.js';
import { optionalId, optionalText, textSchema } from '../../utils/text.js';

export const taskParams = z.object({ taskId: z.uuid() });

export const taskBody = z.strictObject({
  title: textSchema(200, 2),
  note: optionalText(2000),
  caseId: optionalId,
  assigneeId: optionalId,
  dueOn: courtDateSchema.nullish().transform((value) => value ?? null),
  urgent: z.boolean().default(false),
});

export const taskStatusBody = z.strictObject({ status: z.enum(TaskStatus) });

export const listTasksQuery = pageQuerySchema.extend({
  status: z.enum(TaskStatus).default('TODO'),
  assigneeId: z.uuid().optional(),
  caseId: z.uuid().optional(),
  dueOn: courtDateSchema.optional(),
  /** Waiting tasks whose day has passed. */
  overdue: z.stringbool().default(false),
});

export type TaskParams = z.infer<typeof taskParams>;
export type TaskInput = z.infer<typeof taskBody>;
export type TaskStatusInput = z.infer<typeof taskStatusBody>;
export type ListTasksQuery = z.infer<typeof listTasksQuery>;
