import { withFirm, type Tx } from '../../config/database.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/app-error.js';
import { fromDbDate, toDbDate } from '../../utils/dhaka-time.js';
import { toSkipTake } from '../../utils/pagination.js';
import type { AuthContext } from '../../utils/request-context.js';
import { recordActivity } from '../activity/activity.service.js';
import { caseSummarySelect, findClientOf, toCaseSummary } from '../case/case.access.js';
import { clientSearch } from '../client/client.service.js';
import { personSelect, toPerson } from '../member/member.service.js';
import type { ListNotesQuery, NewNoteInput, NoteInput } from './note.validation.js';

/** Newest first. A search looks in the text and at the client. */
export function listNotes(firmId: string, { clientId, caseId, search, ...page }: ListNotesQuery) {
  return withFirm(firmId, async (tx) => {
    const where: Prisma.ContactNoteWhereInput = {
      firmId,
      removedAt: null,
      ...(clientId && { clientId }),
      ...(caseId && { caseId }),
      ...(search && { OR: [{ text: { contains: search, mode: 'insensitive' } }, { client: { OR: clientSearch(search) } }] }),
    };
    const notes = await tx.contactNote.findMany({
      where,
      select: {
        id: true,
        kind: true,
        happenedOn: true,
        text: true,
        client: { select: { id: true, name: true } },
        case: { select: caseSummarySelect },
        author: { select: personSelect },
      },
      orderBy: [{ happenedOn: 'desc' }, { id: 'desc' }],
      ...toSkipTake(page),
    });
    const items = notes.map((note) => ({
      ...note,
      happenedOn: fromDbDate(note.happenedOn),
      case: note.case && toCaseSummary(note.case),
      author: toPerson(note.author),
    }));
    return { items, total: await tx.contactNote.count({ where }) };
  });
}

const toData = ({ kind, happenedOn, text }: NoteInput) => ({ kind, happenedOn: toDbDate(happenedOn), text });

const log = (tx: Tx, { firmId, userId }: AuthContext, action: 'note.added' | 'note.updated' | 'note.removed', clientId: string) =>
  recordActivity(tx, { firmId, actorId: userId, action, entityType: 'client', entityId: clientId });

/** Also for an archived client and a closed case: people still call afterwards. */
export function createNote(auth: AuthContext, input: NewNoteInput): Promise<{ id: string }> {
  const { firmId, userId } = auth;
  return withFirm(firmId, async (tx) => {
    const { id: clientId } = await findClientOf(tx, firmId, input);
    const note = await tx.contactNote.create({
      data: { ...toData(input), firmId, clientId, caseId: input.caseId, authorId: userId },
      select: { id: true },
    });
    await log(tx, auth, 'note.added', clientId);
    return note;
  });
}

async function findNote(tx: Tx, firmId: string, noteId: string) {
  const note = await tx.contactNote.findFirst({
    where: { id: noteId, firmId, removedAt: null },
    select: { clientId: true, authorId: true },
  });
  if (!note) throw new AppError(404, 'NOTE_NOT_FOUND', 'Note not found');
  return note;
}

/** Only the writer: a note says what that person heard. */
export function updateNote(auth: AuthContext, noteId: string, input: NoteInput): Promise<void> {
  const { firmId, userId } = auth;
  return withFirm(firmId, async (tx) => {
    const { clientId, authorId } = await findNote(tx, firmId, noteId);
    if (authorId !== userId) throw new AppError(403, 'NOT_YOUR_NOTE', 'Only the person who wrote this note can change it');
    await tx.contactNote.updateMany({ where: { id: noteId, firmId, authorId: userId, removedAt: null }, data: toData(input) });
    await log(tx, auth, 'note.updated', clientId);
  });
}

/** Hides it everywhere. The row stays in the database. For the writer and the head of chamber. */
export function removeNote(auth: AuthContext, noteId: string): Promise<void> {
  const { firmId, userId, role } = auth;
  return withFirm(firmId, async (tx) => {
    const { clientId, authorId } = await findNote(tx, firmId, noteId);
    if (authorId !== userId && role !== 'OWNER') {
      throw new AppError(403, 'NOT_YOUR_NOTE', 'Only the person who wrote this note can remove it');
    }
    await tx.contactNote.updateMany({ where: { id: noteId, firmId, removedAt: null }, data: { removedAt: new Date() } });
    await log(tx, auth, 'note.removed', clientId);
  });
}
