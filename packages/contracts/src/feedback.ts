export type FeedbackKind =
  | 'RELEVANT'
  | 'NOT_RELEVANT'
  | 'SPAM'
  | 'WRONG_INTENT'
  | 'WRONG_SERVICE'
  | 'GOOD_LEAD';

export interface FeedbackRecord {
  opportunityId: string;
  userId?: string;
  kind: FeedbackKind;
  note?: string;
  createdAt: Date;
}

export type OpportunityStatus =
  | 'NEW'
  | 'ALERTED'
  | 'VIEWED'
  | 'CONTACTED'
  | 'REPLIED'
  | 'WON'
  | 'LOST'
  | 'IGNORED';

export interface StatusEvent {
  opportunityId: string;
  fromStatus: OpportunityStatus | null;
  toStatus: OpportunityStatus;
  actor: string;
  source: 'TELEGRAM' | 'DASHBOARD' | 'SYSTEM';
  occurredAt: Date;
}
