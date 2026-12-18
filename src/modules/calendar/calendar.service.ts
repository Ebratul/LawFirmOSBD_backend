import { withFirm } from '../../config/database.js';
import type { FeatureKey } from '../../config/features.js';
import { fromDbDate, toDbDate } from '../../utils/dhaka-time.js';
import { loadEntitlements } from '../entitlement/entitlement.service.js';
import type { CalendarDay } from './calendar.interface.js';
import type { CalendarQuery } from './calendar.validation.js';

/**
 * Counts for a month view. It reads hearings, appointments and tasks where they live, so nothing is stored twice.
 * A day's details come from the lists of those modules.
 */
export function getCalendar(firmId: string, { from, to, memberId }: CalendarQuery): Promise<CalendarDay[]> {
  return withFirm(firmId, async (tx) => {
    const { features } = await loadEntitlements(tx, firmId);
    const has = (key: FeatureKey) => features.some((feature) => feature.key === key && feature.enabled);
    const range = { gte: toDbDate(from), lte: toDbDate(to) };
    const days = new Map<string, CalendarDay>();
    const add = (kind: 'hearings' | 'appointments' | 'tasks', date: Date | null, count: number) => {
      if (!date) return;
      const key = fromDbDate(date);
      const day = days.get(key) ?? { date: key, hearings: 0, appointments: 0, tasks: 0 };
      days.set(key, { ...day, [kind]: count });
    };

    if (has('HEARINGS')) {
      const rows = await tx.hearing.groupBy({
        by: ['date'],
        where: { firmId, date: range, status: { not: 'CANCELLED' }, ...(memberId && { case: { responsibleId: memberId } }) },
        _count: true,
      });
      for (const row of rows) add('hearings', row.date, row._count);
    }
    const appointments = await tx.appointment.groupBy({
      by: ['date'],
      where: { firmId, date: range, status: 'SCHEDULED', ...(memberId && { memberId }) },
      _count: true,
    });
    for (const row of appointments) add('appointments', row.date, row._count);
    if (has('TASKS')) {
      const rows = await tx.task.groupBy({
        by: ['dueOn'],
        where: { firmId, dueOn: range, status: 'TODO', ...(memberId && { assigneeId: memberId }) },
        _count: true,
      });
      for (const row of rows) add('tasks', row.dueOn, row._count);
    }
    return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
  });
}
