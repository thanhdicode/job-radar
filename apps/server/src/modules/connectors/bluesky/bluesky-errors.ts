import type { ConnectorErrorCode } from '@job-radar/contracts';

/**
 * Typed, classified errors for the Bluesky Jetstream connector.
 */
export type BlueskyErrorCategory =
  | 'AUTH_INVALID'
  | 'PERMISSION_DENIED'
  | 'RATE_LIMITED'
  | 'TRANSIENT_NETWORK'
  | 'REMOTE_5XX'
  | 'REMOTE_4XX'
  | 'PARSER_SCHEMA'
  | 'CONFIG_INVALID'
  | 'FRAME_TOO_LARGE'
  | 'ABORTED'
  | 'UNKNOWN';

export interface BlueskyErrorInfo {
  category: BlueskyErrorCategory;
  code: ConnectorErrorCode;
  /** True when a bounded retry is appropriate. */
  retryable: boolean;
  /** Endpoint id safe to log (no URL secrets). */
  endpointId?: string;
  safeMessage: string;
}

export class BlueskyError extends Error {
  readonly info: BlueskyErrorInfo;
  constructor(info: BlueskyErrorInfo) {
    super(info.safeMessage);
    this.name = 'BlueskyError';
    this.info = info;
  }
  get category(): BlueskyErrorCategory {
    return this.info.category;
  }
  get retryable(): boolean {
    return this.info.retryable;
  }
}

export function classifyWebSocketClose(code: number, reason: string): BlueskyErrorInfo {
  if (code === 1008 || code === 1011) {
    return {
      category: 'PARSER_SCHEMA',
      code: 'PARSER_SCHEMA',
      retryable: false,
      safeMessage: `Jetstream rejected frame (${code}): ${reason.slice(0, 120)}`,
    };
  }
  if (code === 1006) {
    return {
      category: 'TRANSIENT_NETWORK',
      code: 'TRANSIENT_NETWORK',
      retryable: true,
      safeMessage: 'Jetstream connection dropped abnormally (1006)',
    };
  }
  if (code === 1000 || code === 1001) {
    return {
      category: 'ABORTED',
      code: 'TRANSIENT_NETWORK',
      retryable: false,
      safeMessage: `Jetstream closed cleanly (${code}): ${reason.slice(0, 120)}`,
    };
  }
  return {
    category: 'TRANSIENT_NETWORK',
    code: 'TRANSIENT_NETWORK',
    retryable: true,
    safeMessage: `Jetstream closed (${code}): ${reason.slice(0, 120)}`,
  };
}

export function classifyNetworkError(err: unknown): BlueskyErrorInfo {
  if (err instanceof BlueskyError) return err.info;
  if (err instanceof Error && err.name === 'AbortError') {
    return {
      category: 'ABORTED',
      code: 'TRANSIENT_NETWORK',
      retryable: false,
      safeMessage: 'Jetstream operation aborted',
    };
  }
  const message = err instanceof Error ? err.message : String(err);
  return {
    category: 'TRANSIENT_NETWORK',
    code: 'TRANSIENT_NETWORK',
    retryable: true,
    safeMessage: `Jetstream network error: ${message.slice(0, 200)}`,
  };
}

export function frameTooLarge(sizeBytes: number, maxBytes: number): BlueskyError {
  return new BlueskyError({
    category: 'FRAME_TOO_LARGE',
    code: 'PARSER_SCHEMA',
    retryable: true,
    safeMessage: `Jetstream frame ${sizeBytes}B exceeds limit ${maxBytes}B`,
  });
}
