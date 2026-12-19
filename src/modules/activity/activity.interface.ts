export type ActivityAction =
  | 'firm.created'
  | 'firm.renamed'
  | 'firm.exported'
  | 'firm.deletion_requested'
  | 'firm.deletion_cancelled'
  | 'member.joined'
  | 'member.role_changed'
  | 'member.disabled'
  | 'member.enabled'
  | 'invitation.sent'
  | 'invitation.revoked'
  | 'client.created'
  | 'client.updated'
  | 'client.archived'
  | 'client.restored'
  | 'case.created'
  | 'case.updated'
  | 'case.closed'
  | 'case.reopened'
  | 'hearing.scheduled'
  | 'hearing.rescheduled'
  | 'hearing.recorded'
  | 'hearing.corrected'
  | 'task.created'
  | 'task.updated'
  | 'task.done'
  | 'task.cancelled'
  | 'task.reopened'
  | 'appointment.created'
  | 'appointment.updated'
  | 'appointment.cancelled'
  | 'document.uploaded'
  | 'document.updated'
  | 'document.archived'
  | 'document.restored'
  | 'fee.added'
  | 'fee.updated'
  | 'fee.cancelled'
  | 'payment.received'
  | 'payment.cancelled'
  | 'reminders.on'
  | 'reminders.off'
  | 'sms.sent'
  | 'template.saved'
  | 'template.removed'
  | 'note.added'
  | 'note.updated'
  | 'note.removed';

export interface NewActivity {
  firmId: string;
  actorId: string;
  action: ActivityAction;
  entityType: 'firm' | 'member' | 'invitation' | 'client' | 'case' | 'task' | 'template' | 'appointment' | 'document' | 'fee' | 'payment';
  entityId: string;
  /** Small facts for display. Never client data, codes or tokens. */
  metadata?: Record<string, string>;
}
