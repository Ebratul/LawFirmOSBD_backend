export type ActivityAction =
  | 'firm.created'
  | 'firm.renamed'
  | 'member.joined'
  | 'member.role_changed'
  | 'member.disabled'
  | 'member.enabled'
  | 'invitation.sent'
  | 'invitation.revoked';

export interface NewActivity {
  firmId: string;
  actorId: string;
  action: ActivityAction;
  entityType: 'firm' | 'member' | 'invitation';
  entityId: string;
  /** Small facts for display. Never client data, codes or tokens. */
  metadata?: Record<string, string>;
}
