import { withFirm, type Tx } from '../../config/database.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/app-error.js';
import { fromDbDate, toDbDate, todayInDhaka } from '../../utils/dhaka-time.js';
import { toSkipTake } from '../../utils/pagination.js';
import type { AuthContext } from '../../utils/request-context.js';
import type { ActivityAction } from '../activity/activity.interface.js';
import { recordActivity } from '../activity/activity.service.js';
import { caseNotFound, caseSummarySelect, lockCase, toCaseSummary } from '../case/case.access.js';
import type {
  ListHearingsQuery,
  PageQuery,
  ResultInput,
  ScheduleInput,
  UpdateHearingInput,
} from './hearing.validation.js';

const hearingSelect = { id: true, date: true, purpose: true, status: true, result: true } satisfies Prisma.HearingSelect;

const toView = <T extends { date: Date }>(hearing: T) => ({ ...hearing, date: fromDbDate(hearing.date) });

/** The court list for a day or a range, across all cases. */
export function listHearings(firmId: string, { from, to, responsibleId, pending, ...page }: ListHearingsQuery) {
  return withFirm(firmId, async (tx) => {
    const range = { ...(from && { gte: toDbDate(from) }), ...(to && { lte: toDbDate(to) }) };
    const where: Prisma.HearingWhereInput = {
      firmId,
      status: pending ? 'SCHEDULED' : { not: 'CANCELLED' },
      AND: [{ date: range }, ...(pending ? [{ date: { lt: toDbDate(todayInDhaka()) } }] : [])],
      ...(responsibleId && { case: { responsibleId } }),
    };
    const hearings = await tx.hearing.findMany({
      where,
      select: { ...hearingSelect, case: { select: caseSummarySelect } },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      ...toSkipTake(page),
    });
    const items = hearings.map((hearing) => ({ ...toView(hearing), case: toCaseSummary(hearing.case) }));
    return { items, total: await tx.hearing.count({ where }) };
  });
}

/** The diary of one case, newest date first. */
export function listCaseHearings(firmId: string, caseId: string, page: PageQuery) {
  return withFirm(firmId, async (tx) => {
    if (!(await tx.legalCase.findFirst({ where: { id: caseId, firmId }, select: { id: true } }))) throw caseNotFound();
    const where = { firmId, caseId };
    const hearings = await tx.hearing.findMany({
      where,
      select: hearingSelect,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      ...toSkipTake(page),
    });
    return { items: hearings.map(toView), total: await tx.hearing.count({ where }) };
  });
}

const log = (
  tx: Tx,
  { firmId, userId }: AuthContext,
  action: ActivityAction,
  caseId: string,
  metadata: Record<string, string>,
) => recordActivity(tx, { firmId, actorId: userId, action, entityType: 'case', entityId: caseId, metadata });

async function addNextDate(tx: Tx, auth: AuthContext, caseId: string, { date, purpose }: ScheduleInput) {
  const { firmId } = auth;
  const hearing = await tx.hearing.create({
    data: { firmId, caseId, date: toDbDate(date), purpose },
    select: { id: true },
  });
  await log(tx, auth, 'hearing.scheduled', caseId, { date });
  return hearing;
}

export function scheduleHearing(auth: AuthContext, caseId: string, input: ScheduleInput): Promise<{ id: string }> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    await lockCase(tx, firmId, caseId);
    if ((await tx.hearing.count({ where: { firmId, caseId, status: 'SCHEDULED' } })) > 0) {
      throw new AppError(409, 'NEXT_DATE_EXISTS', 'This case already has a date without a result');
    }
    return addNextDate(tx, auth, caseId, input);
  });
}

/** Finds the hearing, locks its case, and reads the hearing again: it may have changed while waiting. */
async function lockHearing(tx: Tx, firmId: string, hearingId: string) {
  const find = () =>
    tx.hearing.findFirst({ where: { id: hearingId, firmId }, select: { caseId: true, date: true, status: true } });
  const before = await find();
  if (!before) throw new AppError(404, 'HEARING_NOT_FOUND', 'Hearing not found');
  await lockCase(tx, firmId, before.caseId);
  return (await find()) ?? before;
}

const alreadyRecorded = () => new AppError(409, 'HEARING_RECORDED', 'The result of this date is already recorded');

export function updateHearing(auth: AuthContext, hearingId: string, { date, purpose, result }: UpdateHearingInput): Promise<void> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    const hearing = await lockHearing(tx, firmId, hearingId);
    const scheduled = hearing.status === 'SCHEDULED';
    if (!scheduled && date !== undefined) throw alreadyRecorded();
    if (scheduled && result !== undefined) {
      throw new AppError(409, 'RESULT_NOT_RECORDED', 'Record the result of this date first');
    }
    await tx.hearing.updateMany({
      where: { id: hearingId, firmId },
      data: {
        ...(date && { date: toDbDate(date) }),
        ...(purpose && { purpose }),
        ...(result !== undefined && { result: result || null }),
      },
    });
    const from = fromDbDate(hearing.date);
    if (date && date !== from) await log(tx, auth, 'hearing.rescheduled', hearing.caseId, { from, to: date });
    else await log(tx, auth, 'hearing.corrected', hearing.caseId, { date: from });
  });
}

/** Writes what happened and sets the next date in one step, so the case never sits between the two. */
export function recordResult(auth: AuthContext, hearingId: string, { next, ...input }: ResultInput): Promise<void> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    const hearing = await lockHearing(tx, firmId, hearingId);
    if (hearing.status !== 'SCHEDULED') throw alreadyRecorded();
    const date = fromDbDate(hearing.date);
    if (date > todayInDhaka()) throw new AppError(409, 'HEARING_IN_FUTURE', 'This date has not come yet');
    if (next && next.date <= date) {
      const message = 'The next date must be after this one';
      throw new AppError(400, 'VALIDATION_ERROR', message, [{ path: 'body.next.date', message }]);
    }
    await tx.hearing.updateMany({ where: { id: hearingId, firmId }, data: input });
    await log(tx, auth, 'hearing.recorded', hearing.caseId, { date });
    if (next) await addNextDate(tx, auth, hearing.caseId, next);
  });
}

/** For closing a case. The caller holds the case lock. */
export async function cancelNextHearing(tx: Tx, firmId: string, caseId: string): Promise<void> {
  await tx.hearing.updateMany({ where: { firmId, caseId, status: 'SCHEDULED' }, data: { status: 'CANCELLED' } });
}
