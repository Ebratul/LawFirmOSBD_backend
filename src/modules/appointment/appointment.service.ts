import { withFirm, type Tx } from '../../config/database.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/app-error.js';
import { fromDbDate, toDbDate } from '../../utils/dhaka-time.js';
import { toSkipTake } from '../../utils/pagination.js';
import type { AuthContext } from '../../utils/request-context.js';
import type { ActivityAction } from '../activity/activity.interface.js';
import { recordActivity } from '../activity/activity.service.js';
import { assertCase, caseSummarySelect, toCaseSummary } from '../case/case.access.js';
import { lockCurrentClient } from '../client/client.service.js';
import { assertAssignable, personSelect, toPerson } from '../member/member.service.js';
import type { AppointmentInput, ListAppointmentsQuery } from './appointment.validation.js';

export function listAppointments(firmId: string, query: ListAppointmentsQuery) {
  const { from, to, clientId, caseId, memberId, ...page } = query;
  return withFirm(firmId, async (tx) => {
    const where: Prisma.AppointmentWhereInput = {
      firmId,
      status: 'SCHEDULED',
      date: { ...(from && { gte: toDbDate(from) }), ...(to && { lte: toDbDate(to) }) },
      ...(clientId && { OR: [{ clientId }, { case: { clientId } }] }),
      ...(caseId && { caseId }),
      ...(memberId && { memberId }),
    };
    const appointments = await tx.appointment.findMany({
      where,
      select: {
        id: true,
        title: true,
        date: true,
        startTime: true,
        endTime: true,
        place: true,
        note: true,
        client: { select: { id: true, name: true, phone: true } },
        case: { select: caseSummarySelect },
        member: { select: personSelect },
      },
      orderBy: [{ date: 'asc' }, { startTime: 'asc' }, { id: 'asc' }],
      ...toSkipTake(page),
    });
    const items = appointments.map((item) => ({
      ...item,
      date: fromDbDate(item.date),
      case: item.case && toCaseSummary(item.case),
      member: toPerson(item.member),
    }));
    return { items, total: await tx.appointment.count({ where }) };
  });
}

type Links = Pick<AppointmentInput, 'clientId' | 'caseId' | 'memberId'>;

async function checkLinks(tx: Tx, firmId: string, input: AppointmentInput, before?: Links): Promise<void> {
  if (input.clientId && input.clientId !== before?.clientId) await lockCurrentClient(tx, firmId, input.clientId);
  if (input.caseId && input.caseId !== before?.caseId) await assertCase(tx, firmId, input.caseId);
  await assertAssignable(tx, firmId, input.memberId, before?.memberId);
}

const log = (tx: Tx, { firmId, userId }: AuthContext, action: ActivityAction, entityId: string, date: string) =>
  recordActivity(tx, { firmId, actorId: userId, action, entityType: 'appointment', entityId, metadata: { date } });

export function createAppointment(auth: AuthContext, input: AppointmentInput): Promise<{ id: string }> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    await checkLinks(tx, firmId, input);
    const data = { ...input, date: toDbDate(input.date), firmId };
    const appointment = await tx.appointment.create({ data, select: { id: true } });
    await log(tx, auth, 'appointment.created', appointment.id, input.date);
    return appointment;
  });
}

/** A cancelled appointment is gone for the reader, so it counts as not found. */
async function findAppointment(tx: Tx, firmId: string, id: string) {
  const appointment = await tx.appointment.findFirst({
    where: { id, firmId, status: 'SCHEDULED' },
    select: { clientId: true, caseId: true, memberId: true, date: true },
  });
  if (!appointment) throw notFound();
  return appointment;
}

const notFound = () => new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found');

export function updateAppointment(auth: AuthContext, id: string, input: AppointmentInput): Promise<void> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    await checkLinks(tx, firmId, input, await findAppointment(tx, firmId, id));
    const { count } = await tx.appointment.updateMany({
      where: { id, firmId, status: 'SCHEDULED' },
      data: { ...input, date: toDbDate(input.date) },
    });
    if (count === 0) throw notFound();
    await log(tx, auth, 'appointment.updated', id, input.date);
  });
}

export function cancelAppointment(auth: AuthContext, id: string): Promise<void> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    const { date } = await findAppointment(tx, firmId, id);
    const { count } = await tx.appointment.updateMany({
      where: { id, firmId, status: 'SCHEDULED' },
      data: { status: 'CANCELLED' },
    });
    if (count === 0) throw notFound();
    await log(tx, auth, 'appointment.cancelled', id, fromDbDate(date));
  });
}
