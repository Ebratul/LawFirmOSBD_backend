import { lockFirm, withFirm, type Tx } from '../../config/database.js';
import { logger } from '../../config/logger.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/app-error.js';
import { toSkipTake } from '../../utils/pagination.js';
import type { AuthContext } from '../../utils/request-context.js';
import { downloadLink, removeFile, storedSize, uploadLink, type UploadLink } from '../../utils/storage.js';
import type { ActivityAction } from '../activity/activity.interface.js';
import { recordActivity } from '../activity/activity.service.js';
import { assertCase, caseSummarySelect, toCaseSummary } from '../case/case.access.js';
import { lockCurrentClient } from '../client/client.service.js';
import { assertStorageRoom } from '../entitlement/entitlement.service.js';
import { personSelect, toPerson } from '../member/member.service.js';
import type { DocumentInput, ListDocumentsQuery, UploadInput } from './document.validation.js';
import { canPreview, contentTypeOf, matchesType } from './file-type.js';

/** An upload that is not finished by then has failed. */
const UPLOAD_HOURS = 1;

/** Everything a firm stores is below one folder, so it can be removed as a whole. */
export const firmFolder = (firmId: string) => `firms/${firmId}/`;
export const documentKey = (firmId: string, documentId: string) => `${firmFolder(firmId)}${documentId}`;

const notFound = () => new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document not found');

export function listDocuments(firmId: string, query: ListDocumentsQuery) {
  const { search, category, clientId, caseId, archived, ...page } = query;
  return withFirm(firmId, async (tx) => {
    const text = search && { contains: search, mode: 'insensitive' as const };
    const where: Prisma.DocumentWhereInput = {
      firmId,
      status: 'READY',
      archivedAt: archived ? { not: null } : null,
      ...(category && { category }),
      ...(caseId && { caseId }),
      AND: [
        ...(text ? [{ OR: [{ title: text }, { fileName: text }] }] : []),
        ...(clientId ? [{ OR: [{ clientId }, { case: { clientId } }] }] : []),
      ],
    };
    const documents = await tx.document.findMany({
      where,
      select: {
        id: true,
        title: true,
        category: true,
        fileName: true,
        contentType: true,
        size: true,
        archivedAt: true,
        createdAt: true,
        case: { select: caseSummarySelect },
        client: { select: { id: true, name: true } },
        uploadedBy: { select: personSelect },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...toSkipTake(page),
    });
    const items = documents.map(({ contentType, ...document }) => ({
      ...document,
      canPreview: canPreview(contentType),
      case: document.case && toCaseSummary(document.case),
      uploadedBy: toPerson(document.uploadedBy),
    }));
    return { items, total: await tx.document.count({ where }) };
  });
}

type Links = Pick<DocumentInput, 'caseId' | 'clientId'>;

async function checkLinks(tx: Tx, firmId: string, input: Links, before?: Links): Promise<void> {
  if (input.clientId && input.clientId !== before?.clientId) await lockCurrentClient(tx, firmId, input.clientId);
  if (input.caseId && input.caseId !== before?.caseId) await assertCase(tx, firmId, input.caseId);
}

const log = (tx: Tx, { firmId, userId }: AuthContext, action: ActivityAction, documentId: string) =>
  recordActivity(tx, { firmId, actorId: userId, action, entityType: 'document', entityId: documentId });

/** A file nobody can reach is not worth failing a request for. */
async function discard(firmId: string, documentId: string): Promise<void> {
  try {
    await removeFile(documentKey(firmId, documentId));
  } catch (error) {
    logger.error({ err: error, documentId }, 'A file could not be removed from the storage');
  }
}

/** Gives up uploads that were left unfinished, and an earlier try of the same file, so they stop using space. */
async function dropUnfinished(tx: Tx, { firmId, userId }: AuthContext, { fileName, size }: UploadInput): Promise<string[]> {
  const oldest = new Date(Date.now() - UPLOAD_HOURS * 60 * 60 * 1000);
  const dropped = await tx.document.updateManyAndReturn({
    where: {
      firmId,
      status: 'UPLOADING',
      OR: [{ createdAt: { lt: oldest } }, { uploadedById: userId, fileName, size }],
    },
    data: { status: 'FAILED' },
    select: { id: true },
  });
  return dropped.map(({ id }) => id);
}

/** Step 1 of 3: reserves the space and returns a link. The browser then sends the file to the storage. */
export async function startUpload(auth: AuthContext, input: UploadInput): Promise<{ id: string; upload: UploadLink }> {
  const { firmId, userId } = auth;
  const contentType = contentTypeOf(input.fileName);
  if (!contentType) throw new Error('uploadBody must check the file name');
  const { id, dropped } = await withFirm(firmId, async (tx) => {
    await lockFirm(tx, firmId);
    await checkLinks(tx, firmId, input);
    const dropped = await dropUnfinished(tx, auth, input);
    await assertStorageRoom(tx, firmId, input.size);
    const { id } = await tx.document.create({
      data: { ...input, contentType, firmId, uploadedById: userId },
      select: { id: true },
    });
    return { id, dropped };
  });
  await Promise.all(dropped.map((documentId) => discard(firmId, documentId)));
  const upload = await uploadLink({ key: documentKey(firmId, id), contentType, fileName: input.fileName, size: input.size });
  return { id, upload };
}

/** Step 3 of 3: checks what arrived. Until then nobody can see or open the document. Safe to send twice. */
export async function finishUpload(auth: AuthContext, documentId: string): Promise<void> {
  const { firmId } = auth;
  const document = await withFirm(firmId, (tx) =>
    tx.document.findFirst({
      where: { id: documentId, firmId, status: { not: 'FAILED' } },
      select: { status: true, size: true, contentType: true },
    }),
  );
  if (!document) throw notFound();
  if (document.status === 'READY') return;

  const key = documentKey(firmId, documentId);
  const size = await storedSize(key);
  if (size === undefined) throw new AppError(409, 'UPLOAD_MISSING', 'The file has not arrived yet');
  const accepted = size === document.size && (await matchesType(key, document.contentType));

  const changed = await withFirm(firmId, async (tx) => {
    const { count } = await tx.document.updateMany({
      where: { id: documentId, firmId, status: 'UPLOADING' },
      data: { status: accepted ? 'READY' : 'FAILED' },
    });
    if (accepted && count > 0) await log(tx, auth, 'document.uploaded', documentId);
    return count > 0;
  });
  if (!accepted) {
    // Only the request that marked it as failed removes the file.
    if (changed) await discard(firmId, documentId);
    throw new AppError(400, 'FILE_TYPE_MISMATCH', 'The content of the file does not match its name');
  }
}

/** A link that works for one minute. Checking the person again for each opening is the point of it. */
export async function getFileLink(firmId: string, documentId: string, download: boolean): Promise<string> {
  const document = await withFirm(firmId, (tx) =>
    tx.document.findFirst({
      where: { id: documentId, firmId, status: 'READY' },
      select: { contentType: true, fileName: true },
    }),
  );
  if (!document) throw notFound();
  return downloadLink({ key: documentKey(firmId, documentId), ...document }, !download && canPreview(document.contentType));
}

export function updateDocument(auth: AuthContext, documentId: string, input: DocumentInput): Promise<void> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    const before = await tx.document.findFirst({
      where: { id: documentId, firmId, status: 'READY' },
      select: { caseId: true, clientId: true },
    });
    if (!before) throw notFound();
    await checkLinks(tx, firmId, input, before);
    await tx.document.updateMany({ where: { id: documentId, firmId }, data: input });
    await log(tx, auth, 'document.updated', documentId);
  });
}

/** Safe to send twice: the second time changes nothing and is not logged. */
export function setArchived(auth: AuthContext, documentId: string, archived: boolean): Promise<void> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    const where = { id: documentId, firmId, status: 'READY' as const };
    const { count } = await tx.document.updateMany({
      where: { ...where, archivedAt: archived ? null : { not: null } },
      data: { archivedAt: archived ? new Date() : null },
    });
    if (count > 0) await log(tx, auth, archived ? 'document.archived' : 'document.restored', documentId);
    else if ((await tx.document.count({ where })) === 0) throw notFound();
  });
}
