import { withFirm, type Tx } from '../../config/database.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { fromDbDate, toDbDate } from '../../utils/dhaka-time.js';
import { toSkipTake } from '../../utils/pagination.js';
import { toLatinDigits } from '../../utils/phone.js';
import type { AuthContext } from '../../utils/request-context.js';
import type { ActivityAction } from '../activity/activity.interface.js';
import { recordActivity } from '../activity/activity.service.js';
import { clientSearch, lockCurrentClient } from '../client/client.service.js';
import { cancelNextHearing } from '../hearing/hearing.service.js';
import { assertAssignable } from '../member/member.service.js';
import { caseNotFound, caseSummarySelect, lockCase, toCaseSummary } from './case.access.js';
import type { CaseInput, CloseCaseInput, ListCasesQuery } from './case.validation.js';

const nextHearing = {
  where: { status: 'SCHEDULED' },
  select: { id: true, date: true, purpose: true },
  take: 1,
} satisfies Prisma.LegalCase$hearingsArgs;

const listSelect = { ...caseSummarySelect, hearings: nextHearing } satisfies Prisma.LegalCaseSelect;

const detailSelect = {
  ...listSelect,
  client: { select: { id: true, name: true, phone: true, contactName: true, smsAllowed: true } },
  lawSections: true,
  filedOn: true,
  note: true,
  outcome: true,
  closedOn: true,
  closingNote: true,
} satisfies Prisma.LegalCaseSelect;

type ListRow = Prisma.LegalCaseGetPayload<{ select: typeof listSelect }>;

const toListView = <T extends ListRow>(row: T) => {
  const { hearings, ...rest } = toCaseSummary(row);
  const [next] = hearings;
  return { ...rest, nextHearing: next ? { ...next, date: fromDbDate(next.date) } : null };
};

/** Matches a number ("123"), a number with its year ("123/2024"), either party, or the client's phone. */
function caseSearch(search: string): Prisma.LegalCaseWhereInput[] {
  const latin = toLatinDigits(search);
  const withYear = /^(.+?)\s*\/\s*(\d{4})$/.exec(latin);
  return [
    { number: { contains: latin, mode: 'insensitive' } },
    ...(withYear ? [{ number: { equals: withYear[1]!, mode: 'insensitive' as const }, year: Number(withYear[2]) }] : []),
    { opposingParty: { contains: search, mode: 'insensitive' } },
    { client: { OR: clientSearch(search) } },
  ];
}

export function listCases(firmId: string, query: ListCasesQuery) {
  return withFirm(firmId, async (tx) => {
    const where: Prisma.LegalCaseWhereInput = {
      firmId,
      ...(query.status && { status: query.status }),
      ...(query.category && { category: query.category }),
      ...(query.clientId && { clientId: query.clientId }),
      ...(query.responsibleId && { responsibleId: query.responsibleId }),
      ...(query.undated && { status: 'OPEN', hearings: { none: { status: 'SCHEDULED' } } }),
      ...(query.search && { OR: caseSearch(query.search) }),
    };
    const cases = await tx.legalCase.findMany({
      where,
      select: listSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...toSkipTake(query),
    });
    return { items: cases.map(toListView), total: await tx.legalCase.count({ where }) };
  });
}

/** Every case of a client, or every case that matches a search. */
export async function findCaseIds(tx: Tx, firmId: string, by: { clientId: string } | { search: string }): Promise<string[]> {
  const where = 'clientId' in by ? { clientId: by.clientId } : { OR: caseSearch(by.search) };
  return (await tx.legalCase.findMany({ where: { firmId, ...where }, select: { id: true } })).map(({ id }) => id);
}

export function getCase(firmId: string, caseId: string) {
  return withFirm(firmId, async (tx) => {
    const found = await tx.legalCase.findFirst({ where: { id: caseId, firmId }, select: detailSelect });
    if (!found) throw caseNotFound();
    const { filedOn, closedOn, ...rest } = toListView(found);
    return { ...rest, filedOn: filedOn && fromDbDate(filedOn), closedOn: closedOn && fromDbDate(closedOn) };
  });
}

/** The client and the responsible person must be usable now, unless the case already had them. */
async function checkLinks(tx: Tx, firmId: string, input: CaseInput, before?: { clientId: string; responsibleId: string | null }) {
  if (input.clientId !== before?.clientId) await lockCurrentClient(tx, firmId, input.clientId);
  await assertAssignable(tx, firmId, input.responsibleId, before?.responsibleId);
}

const toData = ({ filedOn, ...input }: CaseInput) => ({ ...input, filedOn: filedOn && toDbDate(filedOn) });

const log = (tx: Tx, { firmId, userId }: AuthContext, action: ActivityAction, caseId: string) =>
  recordActivity(tx, { firmId, actorId: userId, action, entityType: 'case', entityId: caseId });

export function createCase(auth: AuthContext, input: CaseInput): Promise<{ id: string }> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    await checkLinks(tx, firmId, input);
    const created = await tx.legalCase.create({ data: { ...toData(input), firmId }, select: { id: true } });
    await log(tx, auth, 'case.created', created.id);
    return created;
  });
}

export function updateCase(auth: AuthContext, caseId: string, input: CaseInput): Promise<void> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    await lockCase(tx, firmId, caseId);
    const before = await tx.legalCase.findFirstOrThrow({
      where: { id: caseId, firmId },
      select: { clientId: true, responsibleId: true },
    });
    await checkLinks(tx, firmId, input, before);
    await tx.legalCase.updateMany({ where: { id: caseId, firmId }, data: toData(input) });
    await log(tx, auth, 'case.updated', caseId);
  });
}

export function closeCase(auth: AuthContext, caseId: string, input: CloseCaseInput): Promise<void> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    await lockCase(tx, firmId, caseId);
    await cancelNextHearing(tx, firmId, caseId);
    await tx.legalCase.updateMany({
      where: { id: caseId, firmId },
      data: { status: 'CLOSED', ...input, closedOn: toDbDate(input.closedOn) },
    });
    await log(tx, auth, 'case.closed', caseId);
  });
}

export function reopenCase(auth: AuthContext, caseId: string): Promise<void> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    await lockCase(tx, firmId, caseId, 'CLOSED');
    await tx.legalCase.updateMany({
      where: { id: caseId, firmId },
      data: { status: 'OPEN', outcome: null, closedOn: null, closingNote: null },
    });
    await log(tx, auth, 'case.reopened', caseId);
  });
}
