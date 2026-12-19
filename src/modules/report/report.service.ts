import { withFirm, type Tx } from '../../config/database.js';
import type { FeatureKey } from '../../config/features.js';
import { can } from '../../config/permissions.js';
import { fromDbDate, startOfDay, toDbDate, todayInDhaka } from '../../utils/dhaka-time.js';
import type { AuthContext } from '../../utils/request-context.js';
import { assertFeature, loadEntitlements } from '../entitlement/entitlement.service.js';
import { personSelect, toPerson } from '../member/member.service.js';
import type { MoneySummary, MonthSummary, WorkSummary } from './report.interface.js';

/** The month before, or after. */
const shiftMonth = (month: string, by: number): string => {
  const first = toDbDate(`${month}-01`);
  first.setUTCMonth(first.getUTCMonth() + by);
  return fromDbDate(first).slice(0, 7);
};

/** For a column with a plain day. */
const daysOf = (month: string) => ({ gte: toDbDate(`${month}-01`), lt: toDbDate(`${shiftMonth(month, 1)}-01`) });
/** For a column with a moment. A month starts at midnight in Dhaka, not in London. */
const momentsOf = (month: string) => ({ gte: startOfDay(`${month}-01`), lt: startOfDay(`${shiftMonth(month, 1)}-01`) });

async function hearingSummary(tx: Tx, firmId: string, month: string): Promise<WorkSummary['hearings']> {
  const date = daysOf(month);
  const groups = await tx.hearing.groupBy({ by: ['status'], where: { firmId, date }, _count: true });
  const countOf = (status: string) => groups.find((group) => group.status === status)?._count ?? 0;
  const noResult = await tx.hearing.count({
    where: { firmId, status: 'SCHEDULED', AND: [{ date }, { date: { lt: toDbDate(todayInDhaka()) } }] },
  });
  return { held: countOf('HELD'), adjourned: countOf('ADJOURNED'), noResult, upcoming: countOf('SCHEDULED') - noResult };
}

async function workSummary(tx: Tx, firmId: string, month: string, hasHearings: boolean): Promise<WorkSummary> {
  const createdAt = momentsOf(month);
  const outcomes = await tx.legalCase.groupBy({
    by: ['outcome'],
    where: { firmId, status: 'CLOSED', closedOn: daysOf(month) },
    _count: true,
    orderBy: { outcome: 'asc' },
  });
  return {
    hearings: hasHearings ? await hearingSummary(tx, firmId, month) : null,
    casesAdded: await tx.legalCase.count({ where: { firmId, createdAt } }),
    clientsAdded: await tx.client.count({ where: { firmId, createdAt } }),
    casesClosed: outcomes.reduce((sum, { _count }) => sum + _count, 0),
    outcomes: outcomes.flatMap(({ outcome, _count }) => (outcome ? [{ outcome, count: _count }] : [])),
  };
}

const findPeople = async (tx: Tx, firmId: string, userIds: string[]) => {
  const members = await tx.firmMember.findMany({ where: { firmId, userId: { in: userIds } }, select: personSelect });
  return new Map(members.map((member) => [member.userId, toPerson(member)]));
};

async function moneySummary(tx: Tx, firmId: string, month: string): Promise<MoneySummary> {
  // Sums are bigint, because a firm's total can pass the limit of a 4-byte number.
  // Cancelled payments are left out whole. Their second row names the person who cancelled, not the one who took the money.
  const { gte, lt } = daysOf(month);
  const groups = await tx.$queryRaw<{ method: MoneySummary['methods'][number]['method']; receiver: string; count: number; amount: bigint }[]>`
    SELECT method, received_by_id AS receiver, count(*)::int AS count, sum(amount_poisha)::bigint AS amount
    FROM fee_payments AS paid
    WHERE firm_id = ${firmId}::uuid AND paid_on >= ${gte}::date AND paid_on < ${lt}::date AND cancels_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM fee_payments WHERE firm_id = ${firmId}::uuid AND cancels_id = paid.id)
    GROUP BY method, received_by_id`;
  const [agreed] = await tx.$queryRaw<{ amount: bigint }[]>`
    SELECT coalesce(sum(amount_poisha), 0)::bigint AS amount FROM fees
    WHERE firm_id = ${firmId}::uuid AND agreed_on >= ${gte}::date AND agreed_on < ${lt}::date AND cancelled_at IS NULL`;

  const addUp = <K extends 'method' | 'receiver'>(key: K) => {
    const sums = new Map<(typeof groups)[number][K], { count: number; amountPoisha: number }>();
    for (const group of groups) {
      const sum = sums.get(group[key]) ?? { count: 0, amountPoisha: 0 };
      sums.set(group[key], { count: sum.count + group.count, amountPoisha: sum.amountPoisha + Number(group.amount) });
    }
    return [...sums].sort(([, a], [, b]) => b.amountPoisha - a.amountPoisha);
  };
  const people = await findPeople(tx, firmId, groups.map(({ receiver }) => receiver));
  return {
    receivedPoisha: groups.reduce((sum, { amount }) => sum + Number(amount), 0),
    agreedPoisha: Number(agreed?.amount ?? 0),
    methods: addUp('method').map(([method, sum]) => ({ method, ...sum })),
    receivers: addUp('receiver').flatMap(([userId, sum]) => {
      const person = people.get(userId);
      return person ? [{ person, ...sum }] : [];
    }),
  };
}

/** A month and the one before it, to compare. */
export function getMonthReport({ firmId, role }: AuthContext, month: string) {
  return withFirm(firmId, async (tx) => {
    const { features } = await loadEntitlements(tx, firmId);
    const has = (key: FeatureKey) => features.some((feature) => feature.key === key && feature.enabled);
    const summarise = async (month: string): Promise<MonthSummary> => ({
      month,
      work: has('CASES') ? await workSummary(tx, firmId, month, has('HEARINGS')) : null,
      money: has('FEES') && can(role, 'fee:read') ? await moneySummary(tx, firmId, month) : null,
    });
    return { current: await summarise(month), previous: await summarise(shiftMonth(month, -1)) };
  });
}

/** The open cases as they are now, counted in three ways. */
export function getOpenCases(firmId: string) {
  return withFirm(firmId, async (tx) => {
    assertFeature(await loadEntitlements(tx, firmId), 'CASES', false);
    const where = { firmId, status: 'OPEN' } as const;
    const categories = await tx.legalCase.groupBy({ by: ['category'], where, _count: true });
    const courtLevels = await tx.legalCase.groupBy({ by: ['courtLevel'], where, _count: true });
    const responsible = await tx.legalCase.groupBy({ by: ['responsibleId'], where, _count: true });
    const people = await findPeople(tx, firmId, responsible.flatMap(({ responsibleId }) => responsibleId ?? []));
    const largestFirst = (a: { count: number }, b: { count: number }) => b.count - a.count;
    return {
      total: categories.reduce((sum, { _count }) => sum + _count, 0),
      categories: categories.map(({ category, _count }) => ({ category, count: _count })).sort(largestFirst),
      courtLevels: courtLevels.map(({ courtLevel, _count }) => ({ courtLevel, count: _count })).sort(largestFirst),
      /** A null person means that nobody is responsible. */
      responsible: responsible
        .map(({ responsibleId, _count }) => ({ person: (responsibleId && people.get(responsibleId)) || null, count: _count }))
        .sort(largestFirst),
    };
  });
}
