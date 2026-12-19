import { withFirm, type Tx } from '../../config/database.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/app-error.js';
import { toSkipTake } from '../../utils/pagination.js';
import { phoneSearch } from '../../utils/phone.js';
import type { AuthContext } from '../../utils/request-context.js';
import type { ActivityAction } from '../activity/activity.interface.js';
import { recordActivity } from '../activity/activity.service.js';
import type { ClientInput, ListClientsQuery } from './client.validation.js';

const clientSelect = {
  id: true,
  type: true,
  name: true,
  phone: true,
  contactName: true,
  address: true,
  note: true,
  smsAllowed: true,
  archivedAt: true,
  createdAt: true,
} satisfies Prisma.ClientSelect;

/** Also used by the case search. */
export function clientSearch(search: string): Prisma.ClientWhereInput[] {
  const phone = phoneSearch(search);
  return [
    { name: { contains: search, mode: 'insensitive' } },
    ...(phone ? [{ phone: { contains: phone } }] : []),
  ];
}

export function listClients(firmId: string, query: ListClientsQuery) {
  return withFirm(firmId, async (tx) => {
    const where: Prisma.ClientWhereInput = {
      firmId,
      archivedAt: query.archived ? { not: null } : null,
      ...(query.search && {
        OR: [...clientSearch(query.search), { contactName: { contains: query.search, mode: 'insensitive' } }],
      }),
    };
    const clients = await tx.client.findMany({
      where,
      select: {
        id: true,
        type: true,
        name: true,
        phone: true,
        _count: { select: { cases: { where: { firmId, status: 'OPEN' } } } },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      ...toSkipTake(query),
    });
    const items = clients.map(({ _count, ...client }) => ({ ...client, openCaseCount: _count.cases }));
    return { items, total: await tx.client.count({ where }) };
  });
}

const notFound = () => new AppError(404, 'CLIENT_NOT_FOUND', 'Client not found');

export function getClient(firmId: string, clientId: string) {
  return withFirm(firmId, async (tx) => {
    const client = await tx.client.findFirst({ where: { id: clientId, firmId }, select: clientSelect });
    if (!client) throw notFound();
    return client;
  });
}

/** Holds the client row until the transaction ends, so it cannot be archived while a case is being added. */
async function lockClient(tx: Tx, firmId: string, clientId: string): Promise<{ archived: boolean }> {
  const rows = await tx.$queryRaw<{ archived: boolean }[]>`
    SELECT archived_at IS NOT NULL AS archived FROM clients
    WHERE id = ${clientId}::uuid AND firm_id = ${firmId}::uuid FOR UPDATE`;
  if (!rows[0]) throw notFound();
  return rows[0];
}

/** For adding something new to a client. */
export async function lockCurrentClient(tx: Tx, firmId: string, clientId: string): Promise<void> {
  const { archived } = await lockClient(tx, firmId, clientId);
  if (archived) throw new AppError(409, 'CLIENT_ARCHIVED', 'This client is archived');
}

/** For adding something to the record of a client, who may be archived. */
export async function getClientName(tx: Tx, firmId: string, clientId: string): Promise<string> {
  const client = await tx.client.findFirst({ where: { id: clientId, firmId }, select: { name: true } });
  if (!client) throw notFound();
  return client.name;
}

export const findClientIds = async (tx: Tx, firmId: string, search: string): Promise<string[]> =>
  (await tx.client.findMany({ where: { firmId, OR: clientSearch(search) }, select: { id: true } })).map(({ id }) => id);

const log = (tx: Tx, { firmId, userId }: AuthContext, action: ActivityAction, clientId: string) =>
  recordActivity(tx, { firmId, actorId: userId, action, entityType: 'client', entityId: clientId });

/** A missing choice must not reach the database as undefined. */
const toData = ({ smsAllowed, ...input }: ClientInput) => ({ ...input, ...(smsAllowed !== undefined && { smsAllowed }) });

export function createClient(auth: AuthContext, input: ClientInput): Promise<{ id: string }> {
  return withFirm(auth.firmId, async (tx) => {
    const client = await tx.client.create({ data: { ...toData(input), firmId: auth.firmId }, select: { id: true } });
    await log(tx, auth, 'client.created', client.id);
    return client;
  });
}

export function updateClient(auth: AuthContext, clientId: string, input: ClientInput): Promise<void> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    const { count } = await tx.client.updateMany({ where: { id: clientId, firmId }, data: toData(input) });
    if (count === 0) throw notFound();
    await log(tx, auth, 'client.updated', clientId);
  });
}

export function setArchived(auth: AuthContext, clientId: string, archived: boolean): Promise<void> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    const before = await lockClient(tx, firmId, clientId);
    if (before.archived === archived) return;
    if (archived && (await tx.legalCase.count({ where: { firmId, clientId, status: 'OPEN' } })) > 0) {
      throw new AppError(409, 'CLIENT_HAS_OPEN_CASES', 'Close this client’s cases first');
    }
    await tx.client.updateMany({ where: { id: clientId, firmId }, data: { archivedAt: archived ? new Date() : null } });
    await log(tx, auth, archived ? 'client.archived' : 'client.restored', clientId);
  });
}
