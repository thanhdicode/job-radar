import type { FastScoreResult } from './scoring.js';
import type { NormalizedObservation } from './observation.js';
import type { NotificationIntent } from './notification.js';
import type { NotificationReceipt } from './notification.js';

export type ProcessOutcome =
  | 'CREATED_AND_ALERTED'
  | 'CREATED_NO_ALERT'
  | 'DUPLICATE_OBSERVATION'
  | 'SUPPRESSED';

export interface ProcessResult {
  outcome: ProcessOutcome;
  observation: NormalizedObservation;
  opportunityId: string;
  score: FastScoreResult;
  notificationIntent?: NotificationIntent;
  notificationReceipt?: NotificationReceipt;
  timestamps: {
    connectorReceivedAt: Date;
    normalizedAt: Date;
    fastScoredAt: Date;
    dedupedAt: Date;
    persistedAt: Date;
    telegramRequestStartedAt?: Date;
    telegramAcceptedAt?: Date;
  };
}

export interface Clock {
  now(): Date;
  hrtimeMs(): number;
}
