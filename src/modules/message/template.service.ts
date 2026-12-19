import { lockFirm, withFirm, type Tx } from '../../config/database.js';
import { AppError } from '../../utils/app-error.js';
import type { AuthContext } from '../../utils/request-context.js';
import { recordActivity } from '../activity/activity.service.js';
import type { TemplateInput } from './message.validation.js';

/** The form that sends an SMS shows all of them in one list. */
const MAX_TEMPLATES = 50;

const notFound = () => new AppError(404, 'TEMPLATE_NOT_FOUND', 'Template not found');

const log = (tx: Tx, { firmId, userId }: AuthContext, action: 'template.saved' | 'template.removed', templateId: string) =>
  recordActivity(tx, { firmId, actorId: userId, action, entityType: 'template', entityId: templateId });

export const listTemplates = (firmId: string) =>
  withFirm(firmId, (tx) =>
    tx.smsTemplate.findMany({
      where: { firmId, removedAt: null },
      select: { id: true, title: true, text: true },
      orderBy: [{ title: 'asc' }, { id: 'asc' }],
      take: MAX_TEMPLATES,
    }),
  );

export function createTemplate(auth: AuthContext, input: TemplateInput): Promise<{ id: string }> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    await lockFirm(tx, firmId);
    if ((await tx.smsTemplate.count({ where: { firmId, removedAt: null } })) >= MAX_TEMPLATES) {
      throw new AppError(409, 'TOO_MANY_TEMPLATES', 'Remove a template before adding another');
    }
    const template = await tx.smsTemplate.create({ data: { ...input, firmId }, select: { id: true } });
    await log(tx, auth, 'template.saved', template.id);
    return template;
  });
}

export function updateTemplate(auth: AuthContext, templateId: string, input: TemplateInput): Promise<void> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    const { count } = await tx.smsTemplate.updateMany({ where: { id: templateId, firmId, removedAt: null }, data: input });
    if (count === 0) throw notFound();
    await log(tx, auth, 'template.saved', templateId);
  });
}

/** Messages that were sent with it keep their text. */
export function removeTemplate(auth: AuthContext, templateId: string): Promise<void> {
  const { firmId } = auth;
  return withFirm(firmId, async (tx) => {
    const { count } = await tx.smsTemplate.updateMany({
      where: { id: templateId, firmId, removedAt: null },
      data: { removedAt: new Date() },
    });
    if (count === 0) throw notFound();
    await log(tx, auth, 'template.removed', templateId);
  });
}
