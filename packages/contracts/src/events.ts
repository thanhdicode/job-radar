import type { ConnectorType } from './connector-type.js';

export type ExternalOpenAction =
  | { kind: 'url'; url: string }
  | { kind: 'android_notification'; deviceId: string; notificationRef: string }
  | { kind: 'none'; reasonCode: string };

export interface RawOpportunityEvent {
  schemaVersion: 1;
  connectorType: ConnectorType;
  sourceId: string;
  sourceEventId: string;
  sourcePublishedAt?: string;
  connectorReceivedAt: string;
  author?: {
    platformId?: string;
    username?: string;
    displayName?: string;
  };
  community?: {
    platformId?: string;
    name?: string;
    kind?: 'group' | 'channel' | 'server' | 'instance' | 'feed' | 'unknown';
  };
  content: {
    textOriginal: string;
    title?: string;
    languageHint?: string;
    canonicalUrl?: string;
    openAction?: ExternalOpenAction;
  };
  platform: {
    rawType?: string;
    queryTags?: string[];
    parserVersion: string;
  };
  rawPayload?: unknown;
}
