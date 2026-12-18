import { withFirm, type Tx } from '../../config/database.js';
import type { Prisma, TaskStatus } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/app-error.js';
import { fromDbDate, toDbDate, todayInDhaka } from '../../utils/dhaka-time.js';
import { toSkipTake } from '../../utils/pagination.js';
import type { AuthContext } from '../../utils/request-context.js';
import type { ActivityAction } from '../activity/activity.interface.js';
import { recordActivity } from '../activity/activity.service.js';
import { assertCase, caseSummarySelect, toCaseSummary } from '../case/case.access.js';
import { assertAssignable, personSelect, toPerson } from '../member/member.service.js';
import type { ListTasksQuery, TaskInput } from './task.validation.js';

export function listTasks(firmId: string, { status, assigneeId, caseId, dueOn, overdue, ...page }: ListTasksQuery) {
  return withFirm(firmId, async (tx) => {
    const where: Prisma.TaskWhereInput = {
      firmId,
      status,
      ...(assigneeId && { assigneeId }),
      ...(caseId && { caseId }),
      ...(dueOn && { dueOn: toDbDate(dueOn) }),
      ...(overdue && { status: 'TODO', dueOn: { lt: toDbDate(todayInDhaka()) } }),
    };
    const tasks = await tx.task.findMany({
      where,
      select: {
        id: true,
        title: true,
        note: true,
        dueOn: true,
        urgent: true,
        status: true,
        finishedAt: true,
        assignee: { select: personSelect },
        case: { select: caseSummarySelect },
      },
      orderBy:
        status === 'TODO'
          ? [{ dueOn: { sort: 'asc', nulls: 'last' } }, { urgent: 'desc' }, { id: 'asc' }]
          : [{ finishedAt: 'desc' }, { id: 'desc' }],
      ...toSkipTake(page),
    });
    const items = tasks.map((task) => ({
      ...task,
      dueOn: task.dueOn && fromDbDate(task.dueOn),
      assignee: toPerson(task.assignee),
      case: task.case && toCaseSummary(task.case),
    }));
    return { items, total: await tx.task.count({ where }) };
  });
}

const toData = ({ dueOn, ...input }: TaskInput) => ({ ...input, dueOn: dueOn && toDbDate(dueOn) });

const log = (tx: Tx, { firmId, userId }: AuthContext, action: ActivityAction, taskId: string) =>
  recordActivity(tx, { firmId, actorId: userId, action, entityType: 'task', entityId: taskId });

export function createTask(auth: AuthContext, input: TaskInput): Promise<{ id: string }> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    if (input.caseId) await assertCase(tx, firmId, input.caseId);
    await assertAssignable(tx, firmId, input.assigneeId);
    const task = await tx.task.create({ data: { ...toData(input), firmId }, select: { id: true } });
    await log(tx, auth, 'task.created', task.id);
    return task;
  });
}

async function findTask(tx: Tx, firmId: string, taskId: string) {
  const task = await tx.task.findFirst({
    where: { id: taskId, firmId },
    select: { status: true, caseId: true, assigneeId: true },
  });
  if (!task) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');
  return task;
}

export function updateTask(auth: AuthContext, taskId: string, input: TaskInput): Promise<void> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    const before = await findTask(tx, firmId, taskId);
    if (input.caseId && input.caseId !== before.caseId) await assertCase(tx, firmId, input.caseId);
    await assertAssignable(tx, firmId, input.assigneeId, before.assigneeId);
    // The status is part of the filter, so a task finished a moment ago by someone else is not changed.
    const { count } = await tx.task.updateMany({ where: { id: taskId, firmId, status: 'TODO' }, data: toData(input) });
    if (count === 0) throw new AppError(409, 'TASK_FINISHED', 'This task is finished. Open it again first');
    await log(tx, auth, 'task.updated', taskId);
  });
}

const STATUS_ACTION = { TODO: 'task.reopened', DONE: 'task.done', CANCELLED: 'task.cancelled' } as const;

/** Safe to send twice: the second time changes nothing and is not logged. */
export function setTaskStatus(auth: AuthContext, taskId: string, status: TaskStatus): Promise<void> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    await findTask(tx, firmId, taskId);
    const { count } = await tx.task.updateMany({
      where: { id: taskId, firmId, status: { not: status } },
      data: { status, finishedAt: status === 'TODO' ? null : new Date() },
    });
    if (count > 0) await log(tx, auth, STATUS_ACTION[status], taskId);
  });
}
