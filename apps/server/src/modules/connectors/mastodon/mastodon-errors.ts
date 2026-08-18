import type { ConnectorErrorCode } from '@job-radar/contracts';

/**
 * Typed, classified errors for the Mastodon streaming connector.
 */
export type MastodonErrorCategory =
  | 'AUTH_INVALID'
  | 'PERMISSION_DENIED'
  | 'RATE_LIMITED'
  | 'TRANSIENT_NETWORK'
  | 'REMOTE_5XX'
  | 'REMOTE_4XX'
  | 'PARSER_SCHEMA'
  | 'CONFIG_INVALID'
  | 'STREAM_PARSE'
  | 'ABORTED'
  | 'UNKNOWN';

export interface MastodonErrorInfo {
  category: MastodonErrorCategory;
  code: ConnectorErrorCode;
  /** True when a bounded retry is appropriate. */
  retryable: boolean;
  /** Instance id safe to log. */
  instanceId?: string;
  safeMessage: string;
}

export class MastodonError extends Error {
  readonly info: MastodonErrorInfo;
  constructor(info: MastodonErrorInfo) {
    super(info.safeMessage);
    this.name = 'MastodonError';
    this.info = info;
  }
  get category(): MastodonErrorCategory {
    return this.info.category;
  }
  get retryable(): boolean {
    return this.info.retryable;
  }
}

export function classifyHttpStatus(status: number, instanceId: string): MastodonErrorInfo {
  if (status === 401) {
    return {
      category: 'AUTH_INVALID',
      code: 'AUTH_REQUIRED',
      retryable: false,
      instanceId,
      safeMessage: `Mastodon instance ${instanceId} rejected access token (401)`,
    };
  }
  if (status === 403) {
    return {
      category: 'PERMISSION_DENIED',
      code: 'PERMISSION_DENIED',
      retryable: false,
      instanceId,
      safeMessage: `Mastodon instance ${instanceId} permission denied (403)`,
    };
  }
  if (status === 429) {
    return {
      category: 'RATE_LIMITED',
      code: 'RATE_LIMITED',
      retryable: true,
      instanceId,
      safeMessage: `Mastodon instance ${instanceId} rate limited (429)`,
    };
  }
  if (status >= 500 && status < 600) {
    return {
      category: 'REMOTE_5XX',
      code: 'REMOTE_5XX',
      retryable: true,
      instanceId,
      safeMessage: `Mastodon instance ${instanceId} server error (${status})`,
    };
  }
  if (status >= 400 && status < 500) {
    return {
      category: 'REMOTE_4XX',
      code: 'UNKNOWN',
      retryable: false,
      instanceId,
      safeMessage: `Mastodon instance ${instanceId} client error (${status})`,
    };
  }
  return {
    category: 'UNKNOWN',
    code: 'UNKNOWN',
    retryable: false,
    instanceId,
    safeMessage: `Mastodon instance ${instanceId} unexpected status (${status})`,
  };
}

export function classifyNetworkError(err: unknown, instanceId: string): MastodonErrorInfo {
  if (err instanceof MastodonError) return err.info;
  if (err instanceof Error && err.name === 'AbortError') {
    return {
      category: 'ABORTED',
      code: 'TRANSIENT_NETWORK',
      retryable: false,
      instanceId,
      safeMessage: `Mastodon instance ${instanceId} operation aborted`,
    };
  }
  const message = err instanceof Error ? err.message : String(err);
  return {
    category: 'TRANSIENT_NETWORK',
    code: 'TRANSIENT_NETWORK',
    retryable: true,
    instanceId,
    safeMessage: `Mastodon instance ${instanceId} network error: ${message.slice(0, 200)}`,
  };
}
