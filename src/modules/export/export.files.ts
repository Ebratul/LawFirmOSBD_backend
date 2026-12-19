import type { Tx } from '../../config/database.js';

/** Small enough for a phone, and little is lost when the connection breaks. */
const PART_BYTES = 500 * 1024 * 1024;
const PART_FILES = 2000;

export interface ExportFile {
  id: string;
  part: number;
  /** The place inside the ZIP file. */
  path: string;
  size: number;
  createdAt: Date;
}

/** Windows refuses these signs, and a dot or space at the end. */
const safe = (text: string, length: number): string =>
  [...text.replace(/[\p{Cc}\\/:*?"<>|]/gu, '-').replace(/\s+/g, ' ')].slice(0, length).join('').replace(/^[ .]+|[ .]+$/g, '') || '-';

function safeFileName(name: string): string {
  const dot = name.lastIndexOf('.');
  return `${safe(name.slice(0, dot), 80)}${name.slice(dot).toLowerCase()}`;
}

/** Numbers as in the Excel file. Rows are only added at the end, so a number stays the same from one copy to the next. */
export async function numberRows(tx: Tx, firmId: string) {
  const oldestFirst = [{ createdAt: 'asc' as const }, { id: 'asc' as const }];
  const clients = await tx.client.findMany({ where: { firmId }, select: { id: true, name: true }, orderBy: oldestFirst });
  const cases = await tx.legalCase.findMany({
    where: { firmId },
    select: { id: true, clientId: true, number: true, year: true },
    orderBy: oldestFirst,
  });
  return {
    clients: new Map(clients.map(({ id, name }, index) => [id, { no: index + 1, name }])),
    cases: new Map(
      cases.map(({ id, clientId, number, year }, index) => [
        id,
        { no: index + 1, clientId, title: [number, year].filter(Boolean).join('/') },
      ]),
    ),
  };
}
export type Numbers = Awaited<ReturnType<typeof numberRows>>;

/** Every finished document, also the archived ones, in folders by client and case. */
export async function listFiles(tx: Tx, firmId: string, numbers: Numbers): Promise<ExportFile[]> {
  const documents = await tx.document.findMany({
    where: { firmId, status: 'READY' },
    select: { id: true, fileName: true, size: true, caseId: true, clientId: true, createdAt: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  let part = 1;
  let bytes = 0;
  let files = 0;
  return documents.map(({ id, fileName, size, caseId, clientId, createdAt }, index) => {
    if (files > 0 && (bytes + size > PART_BYTES || files >= PART_FILES)) {
      part += 1;
      bytes = 0;
      files = 0;
    }
    bytes += size;
    files += 1;
    const legalCase = caseId ? numbers.cases.get(caseId) : undefined;
    const client = numbers.clients.get(legalCase?.clientId ?? clientId ?? '');
    const path = [
      client ? `${client.no} ${safe(client.name, 40)}` : 'চেম্বার',
      ...(legalCase ? [safe(`মামলা ${legalCase.no} ${legalCase.title}`, 50)] : []),
      `${index + 1} ${safeFileName(fileName)}`,
    ].join('/');
    return { id, part, path, size, createdAt };
  });
}
