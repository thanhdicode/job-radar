/**
 * Typed, classified errors for the Threads connector.
 *
 * Errors are categorized as retryable or non-retryable so the client and
 * scheduler can apply bounded backoff only to transient failures and stop
 * immediately on auth/permission/config problems.
 */

import type { ConnectorErrorCode } from '@job-radar/contracts';

export type ThreadsErrorCategory =
  | 'AUTH_INVALID'
  | 'PERMISSION_DENIED'
  | 'RATE_LIMITED'
  | 'TRANSIENT_NETWORK'
  | 'REMOTE_5XX'
  | 'REMOTE_4XX'
  | 'PARSER_SCHEMA'
  | 'CONFIG_INVALID'
  | 'ABORTED'
  | 'UNKNOWN';

export interface ThreadsErrorInfo {
  category: ThreadsErrorCategory;
  code: ConnectorErrorCode;
  /** True when a bounded retry is appropriate (network/429/5xx). */
  retryable: boolean;
  /** Seconds to wait before retrying, when provided by the API (429 Retry-After). */
  retryAfterSeconds: number | null;
  /** HTTP status if applicable. */
  status: number | null;
  /** Safe, token-free human message. */
  safeMessage: string;
}

export class ThreadsApiError extends Error {
  readonly info: ThreadsErrorInfo;
  constructor(info: ThreadsErrorInfo) {
    super(info.safeMessage);
    this.name = 'ThreadsApiError';
    this.info = info;
  }

  get category(): ThreadsErrorInfo['category'] {
    return this.info.category;
  }
  get retryable(): boolean {
    return this.info.retryable;
  }
  get retryAfterSeconds(): number | null {
    return this.info.retryAfterSeconds;
  }
  get code(): ConnectorErrorCode {
    return this.info.code;
  }
}

/** Remove any access_token query param so URLs are safe to log. */
export function redactUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    u.searchParams.delete('access_token');
    return `${u.origin}${u.pathname}`;
  } catch {
    return '[invalid-url]';
  }
}

/** Parse a Retry-After header value (seconds or HTTP-date) into seconds. */
export function parseRetryAfter(headerValue: string | null | undefined): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10);
    return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
  }
  const asDate = Date.parse(trimmed);
  if (Number.isFinite(asDate)) {
    const seconds = Math.ceil((asDate - Date.now()) / 1000);
    return seconds >= 0 ? seconds : null;
  }
  return null;
}

/** Classify an HTTP status into a Threads error category. */
export function classifyHttpStatus(
  status: number,
  retryAfter: number | null,
): ThreadsErrorInfo {
  if (status === 401) {
    return {
      category: 'AUTH_INVALID',
      code: 'AUTH_REQUIRED',
      retryable: false,
      retryAfterSeconds: null,
      status,
      safeMessage: 'Threads API rejected access token (401)',
    };
  }
  if (status === 403) {
    return {
      category: 'PERMISSION_DENIED',
      code: 'PERMISSION_DENIED',
      retryable: false,
      retryAfterSeconds: null,
      status,
      safeMessage: 'Threads API permission denied (403)',
    };
  }
  if (status === 429) {
    return {
      category: 'RATE_LIMITED',
      code: 'RATE_LIMITED',
      retryable: true,
      retryAfterSeconds: retryAfter,
      status,
      safeMessage: `Threads API rate limited (429)${retryAfter !== null ? `; retry after ${retryAfter}s` : ''}`,
    };
  }
  if (status >= 500 && status < 600) {
    return {
      category: 'REMOTE_5XX',
      code: 'REMOTE_5XX',
      retryable: true,
      retryAfterSeconds: null,
      status,
      safeMessage: `Threads API server error (${status})`,
    };
  }
  if (status >= 400 && status < 500) {
    return {
      category: 'REMOTE_4XX',
      code: 'UNKNOWN',
      retryable: false,
      retryAfterSeconds: null,
      status,
      safeMessage: `Threads API client error (${status})`,
    };
  }
  return {
    category: 'UNKNOWN',
    code: 'UNKNOWN',
    retryable: false,
    retryAfterSeconds: null,
    status,
    safeMessage: `Threads API unexpected status (${status})`,
  };
}

/** Classify a network/abort error into a Threads error category. */
export function classifyNetworkError(err: unknown): ThreadsErrorInfo {
  if (err instanceof Error && err.name === 'AbortError') {
    return {
      category: 'ABORTED',
      code: 'TRANSIENT_NETWORK',
      retryable: false,
      retryAfterSeconds: null,
      status: null,
      safeMessage: 'Threads API request aborted',
    };
  }
  const message = err instanceof Error ? err.message : String(err);
  const isTimeout = /timeout|timed out|abort/i.test(message);
  return {
    category: isTimeout ? 'TRANSIENT_NETWORK' : 'TRANSIENT_NETWORK',
    code: 'TRANSIENT_NETWORK',
    retryable: true,
    retryAfterSeconds: null,
    status: null,
    safeMessage: `Threads API network error: ${message.slice(0, 200)}`,
  };
}
