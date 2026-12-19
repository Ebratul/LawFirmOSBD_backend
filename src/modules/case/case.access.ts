import type { Tx } from '../../config/database.js';
import type { CaseStatus, Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/app-error.js';
import { personSelect, toPerson } from '../member/member.service.js';

/** Enough to recognise a case in a list. The frontend builds its title from these. */
export const caseSummarySelect = {
  id: true,
  clientRole: true,
  opposingParty: true,
  category: true,
  caseType: true,
  number: true,
  year: true,
  courtLevel: true,
  courtName: true,
  district: true,
  status: true,
  client: { select: { id: true, name: true } },
  responsible: { select: personSelect },
} satisfies Prisma.LegalCaseSelect;

type CaseSummaryRow = Prisma.LegalCaseGetPayload<{ select: typeof caseSummarySelect }>;

export const toCaseSummary = <T extends CaseSummaryRow>({ responsible, ...row }: T) => ({
  ...row,
  responsible: toPerson(responsible),
});

export const caseNotFound = () => new AppError(404, 'CASE_NOT_FOUND', 'Case not found');

/** For a record that links to a case. A closed case is allowed: work such as collecting a copy comes after it. */
export async function assertCase(tx: Tx, firmId: string, caseId: string): Promise<void> {
  if ((await tx.legalCase.count({ where: { id: caseId, firmId } })) === 0) throw caseNotFound();
}

/** For a record of a client that may link to a case. The client comes from the case, so the two always match. */
export async function findClientOf(tx: Tx, firmId: string, { caseId, clientId }: { caseId: string | null; clientId: string | null }) {
  const id = caseId ? (await tx.legalCase.findFirst({ where: { id: caseId, firmId }, select: { clientId: true } }))?.clientId : clientId;
  if (!id && caseId) throw caseNotFound();
  const client = id && (await tx.client.findFirst({ where: { id, firmId }, select: { id: true, phone: true, smsAllowed: true } }));
  if (!client) throw new AppError(404, 'CLIENT_NOT_FOUND', 'Client not found');
  return client;
}

export async function getCaseClientName(tx: Tx, firmId: string, caseId: string): Promise<string> {
  const found = await tx.legalCase.findFirst({ where: { id: caseId, firmId }, select: { client: { select: { name: true } } } });
  if (!found) throw caseNotFound();
  return found.client.name;
}

/**
 * Holds the case row until the transaction ends. Every change to a case or its diary starts here,
 * so two people cannot give one case two next dates, or add a date while it is being closed.
 */
export async function lockCase(tx: Tx, firmId: string, caseId: string, expected: CaseStatus = 'OPEN'): Promise<void> {
  const rows = await tx.$queryRaw<{ status: CaseStatus }[]>`
    SELECT status FROM cases WHERE id = ${caseId}::uuid AND firm_id = ${firmId}::uuid FOR UPDATE`;
  if (!rows[0]) throw caseNotFound();
  if (rows[0].status !== expected) {
    throw expected === 'OPEN'
      ? new AppError(409, 'CASE_CLOSED', 'This case is closed. Open it again first')
      : new AppError(409, 'CASE_OPEN', 'This case is already open');
  }
}
