import type { ConnectorType } from './connector-type.js';
import type { ExternalOpenAction } from './events.js';
import type { ScoreBand } from './scoring.js';

export type NotificationChannel = 'telegram';

export type NotificationStatus = 'PENDING' | 'SENDING' | 'SENT' | 'FAILED' | 'EXPIRED';

export interface NotificationIntent {
  notificationId: string;
  opportunityId: string;
  channel: NotificationChannel;
  generation: number;
  band: ScoreBand;
  score: number;
  sourceId: string;
  connectorType: ConnectorType;
  textOriginal: string;
  textNormalized: string;
  sourcePublishedAt?: Date;
  title?: string;
  author?: Record<string, string>;
  community?: Record<string, string>;
  openAction: ExternalOpenAction;
  matchedEvidence: string[];
  suppressionReasons: string[];
  createdAt: Date;
}

export interface NotificationReceipt {
  status: 'SENT' | 'FAILED' | 'EXPIRED';
  externalChatId?: string;
  externalMessageId?: string;
  errorCode?: string;
  errorMessage?: string;
  telegramRequestStartedAt?: Date;
  telegramAcceptedAt?: Date;
}

export interface NotificationDispatcher {
  send(intent: NotificationIntent): Promise<NotificationReceipt>;
  /**
   * Append/edit text on an already-delivered alert (e.g. async enrichment).
   * Optional: notifiers that cannot edit return false / are absent.
   */
  editMessageText?(chatId: string, messageId: string, text: string): Promise<boolean>;
}
