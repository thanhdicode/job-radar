import type { XErrorCategory, XRateLimitInfo } from './x-types.js';

export interface XErrorInfo {
  category: XErrorCategory;
  retryable: boolean;
  status: number | null;
  rateLimit?: XRateLimitInfo;
  safeMessage: string;
}

export class XApiError extends Error {
  readonly info: XErrorInfo;

  constructor(info: XErrorInfo) {
    super(info.safeMessage);
    this.name = 'XApiError';
    this.info = info;
  }

  get category(): XErrorCategory {
    return this.info.category;
  }

  get retryable(): boolean {
    return this.info.retryable;
  }
}

export function parseRateLimitHeaders(headers: Headers): XRateLimitInfo {
  const out: XRateLimitInfo = {};
  const limit = parseHeaderInt(headers.get('x-rate-limit-limit'));
  const remaining = parseHeaderInt(headers.get('x-rate-limit-remaining'));
  const reset = parseHeaderInt(headers.get('x-rate-limit-reset'));
  const retryAfter = parseRetryAfter(headers.get('retry-after'));
  if (limit !== null) out.limit = limit;
  if (remaining !== null) out.remaining = remaining;
  if (reset !== null) out.resetEpochSeconds = reset;
  if (retryAfter !== null) out.retryAfterSeconds = retryAfter;
  return out;
}

export function parseRetryAfter(headerValue: string | null | undefined): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (/^\d+$/.test(trimmed)) return Number.parseInt(trimmed, 10);
  const at = Date.parse(trimmed);
  if (!Number.isFinite(at)) return null;
  return Math.max(0, Math.ceil((at - Date.now()) / 1000));
}

function parseHeaderInt(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : null;
}

export function classifyHttpStatus(status: number, headers: Headers): XErrorInfo {
  const rateLimit = parseRateLimitHeaders(headers);
  if (status === 401) {
    return {
      category: 'AUTH_REQUIRED',
      retryable: false,
      status,
      rateLimit,
      safeMessage: 'X API rejected bearer token (401)',
    };
  }
  if (status === 403) {
    return {
      category: 'FORBIDDEN',
      retryable: false,
      status,
      rateLimit,
      safeMessage: 'X API permission denied (403)',
    };
  }
  if (status === 429) {
    return {
      category: 'RATE_LIMITED',
      retryable: true,
      status,
      rateLimit,
      safeMessage: 'X API rate limit reached (429)',
    };
  }
  if (status >= 500 && status < 600) {
    return {
      category: 'REMOTE_5XX',
      retryable: true,
      status,
      rateLimit,
      safeMessage: `X API server error (${status})`,
    };
  }
  if (status === 400 || status === 422) {
    return {
      category: 'INVALID_RULE',
      retryable: false,
      status,
      rateLimit,
      safeMessage: `X API rejected rule request (${status})`,
    };
  }
  return {
    category: 'UNKNOWN',
    retryable: false,
    status,
    rateLimit,
    safeMessage: `X API unexpected status (${status})`,
  };
}

export function classifyNetworkError(err: unknown): XErrorInfo {
  if (err instanceof Error && err.name === 'AbortError') {
    return {
      category: 'ABORTED',
      retryable: false,
      status: null,
      safeMessage: 'X API request aborted',
    };
  }
  const message = err instanceof Error ? err.message : String(err);
  return {
    category: 'TRANSIENT_NETWORK',
    retryable: true,
    status: null,
    safeMessage: `X API network error: ${message.slice(0, 160)}`,
  };
}

export function redactBearer(value: string): string {
  return value.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]');
}

