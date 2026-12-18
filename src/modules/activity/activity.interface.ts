export type ActivityAction =
  | 'firm.created'
  | 'firm.renamed'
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
  | 'hearing.corrected';

export interface NewActivity {
  firmId: string;
  actorId: string;
  action: ActivityAction;
  entityType: 'firm' | 'member' | 'invitation' | 'client' | 'case';
  entityId: string;
  /** Small facts for display. Never client data, codes or tokens. */
  metadata?: Record<string, string>;
}
