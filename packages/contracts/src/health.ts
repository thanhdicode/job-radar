export type ConnectorState =
  | 'DISABLED'
  | 'STARTING'
  | 'RUNNING'
  | 'CONNECTING'
  | 'RECONCILING_RULES'
  | 'RECONNECTING'
  | 'DEGRADED'
  | 'RATE_LIMITED'
  | 'AUTH_REQUIRED'
  | 'CONFIG_REQUIRED'
  | 'COST_LIMIT_REACHED'
  | 'FAILED'
  | 'STOPPED';

export interface ConnectorHealth {
  state: ConnectorState;
  sourceId: string;
  lastEventAt?: string;
  lastSuccessAt?: string;
  lastErrorAt?: string;
  retryAt?: string;
  reasonCode?: string;
  safeMessage?: string;
  lagSeconds?: number;
  /** Connector-specific per-instance health, e.g. for federated Mastodon. */
  instances?: unknown[];
}

export type ConnectorErrorCode =
  | 'AUTH_REQUIRED'
  | 'PERMISSION_DENIED'
  | 'RATE_LIMITED'
  | 'TRANSIENT_NETWORK'
  | 'REMOTE_5XX'
  | 'PARSER_SCHEMA'
  | 'CONFIG_INVALID'
  | 'UNKNOWN';

export class ConnectorError extends Error {
  readonly code: ConnectorErrorCode;
  readonly retryable: boolean;
  constructor(code: ConnectorErrorCode, message: string, retryable: boolean) {
    super(message);
    this.name = 'ConnectorError';
    this.code = code;
    this.retryable = retryable;
  }
}
