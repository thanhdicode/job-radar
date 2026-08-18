import type { ConnectorType } from './connector-type.js';
import type { ExternalOpenAction } from './events.js';

export interface NormalizedObservation {
  observationId: string;
  sourceId: string;
  sourceEventId: string;
  connectorType: ConnectorType;
  textOriginal: string;
  textNormalized: string;
  textSearch: string;
  urls: string[];
  phones: string[];
  handles: string[];
  sourcePublishedAt?: Date;
  connectorReceivedAt: Date;
  fingerprintExact: string;
  fingerprintNear: string;
  author?: Record<string, string>;
  community?: Record<string, string>;
  openAction: ExternalOpenAction;
  metadata: Record<string, unknown>;
}
