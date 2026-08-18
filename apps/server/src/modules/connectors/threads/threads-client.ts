import type { Logger } from '@job-radar/observability';
import type { ThreadsSearchPage, ThreadsPost } from './threads.types.js';
import { parseThreadsSearchResponse, ThreadsResponseValidationError } from './threads.types.js';
import {
  ThreadsApiError,
  classifyHttpStatus,
  classifyNetworkError,
  parseRetryAfter,
  redactUrl,
  type ThreadsErrorInfo,
} from './threads-errors.js';

export interface ThreadsClientConfig {
  apiBaseUrl: string;
  apiVersion: string;
  accessToken: string;
  requestTimeoutMs: number;
  maxRetries: number;
}

export interface KeywordSearchParams {
  q: string;
  searchType?: 'TOP' | 'RECENT';
  searchMode?: 'KEYWORD' | 'TAG';
  /** Unix-seconds start boundary. */
  since?: number;
  /** Unix-seconds end boundary. */
  until?: number;
  limit: number;
  fields?: string[];
}

export interface ThreadsClientDeps {
  fetchImpl?: typeof fetch;
  logger?: Logger;
}

const DEFAULT_FIELDS = [
  'id',
  'text',
  'media_type',
  'media_product_type',
  'permalink',
  'timestamp',
  'username',
  'shortcode',
  'has_replies',
  'is_quote_post',
  'is_reply',
];

const MAX_BACKOFF_MS = 30_000;
const BASE_BACKOFF_MS = 500;

function fullJitterDelay(attempt: number): number {
  const ceiling = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** attempt);
  return Math.floor(Math.random() * ceiling);
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export class ThreadsClient {
  private readonly config: ThreadsClientConfig;
  private readonly fetchImpl: typeof fetch;
  private readonly logger: Logger | undefined;

  constructor(config: ThreadsClientConfig, deps: ThreadsClientDeps = {}) {
    this.config = config;
    this.fetchImpl = deps.fetchImpl ?? globalThis.fetch;
    this.logger = deps.logger;
  }

  /**
   * Perform a keyword search with bounded retry/backoff for transient failures.
   * Auth/permission/schema errors throw immediately without retrying.
   */
  async keywordSearch(params: KeywordSearchParams, signal: AbortSignal): Promise<ThreadsSearchPage> {
    let lastError: ThreadsApiError | undefined;
    const maxAttempts = this.config.maxRetries + 1;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (signal.aborted) {
        throw new ThreadsApiError(classifyNetworkError(new Error('aborted')));
      }
      try {
        return await this.keywordSearchOnce(params, signal);
      } catch (err) {
        const info = toThreadsErrorInfo(err);
        lastError = new ThreadsApiError(info);
        if (this.logger) {
          this.logger.warn(
            {
              attempt,
              category: info.category,
              retryable: info.retryable,
              status: info.status,
              retryAfterSeconds: info.retryAfterSeconds,
            },
            'threads keyword_search attempt failed',
          );
        }
        if (!info.retryable || attempt === maxAttempts - 1) {
          throw lastError;
        }
        const retryAfter = info.retryAfterSeconds ?? 0;
        const backoffMs = retryAfter > 0 ? Math.min(retryAfter * 1000, MAX_BACKOFF_MS) : fullJitterDelay(attempt);
        await sleep(backoffMs, signal);
        if (signal.aborted) {
          throw new ThreadsApiError(classifyNetworkError(new Error('aborted')));
        }
      }
    }
    throw lastError ?? new ThreadsApiError({
      category: 'UNKNOWN',
      code: 'UNKNOWN',
      retryable: false,
      retryAfterSeconds: null,
      status: null,
      safeMessage: 'threads keyword_search exhausted retries',
    });
  }

  /** Single keyword_search attempt with timeout. Exposed for testing. */
  async keywordSearchOnce(params: KeywordSearchParams, signal: AbortSignal): Promise<ThreadsSearchPage> {
    const url = this.buildUrl(params);
    const timeoutController = new AbortController();
    const timeoutTimer = setTimeout(
      () => timeoutController.abort(),
      this.config.requestTimeoutMs,
    );
    const onParentAbort = () => timeoutController.abort();
    if (signal.aborted) {
      timeoutController.abort();
    } else {
      signal.addEventListener('abort', onParentAbort, { once: true });
    }
    try {
      let response: Response;
      try {
        response = await this.fetchImpl(url, {
          method: 'GET',
          signal: timeoutController.signal,
        });
      } catch (err) {
        if (signal.aborted) {
          throw new ThreadsApiError(classifyNetworkError(new Error('aborted')));
        }
        throw new ThreadsApiError(classifyNetworkError(err));
      }

      if (!response.ok) {
        const retryAfter = parseRetryAfter(response.headers.get('retry-after'));
        const info = classifyHttpStatus(response.status, retryAfter);
        throw new ThreadsApiError(info);
      }

      let body: unknown;
      try {
        body = await response.json();
      } catch (err) {
        throw new ThreadsApiError({
          category: 'PARSER_SCHEMA',
          code: 'PARSER_SCHEMA',
          retryable: false,
          retryAfterSeconds: null,
          status: response.status,
          safeMessage: `threads response body not valid JSON: ${(err as Error).message.slice(0, 160)}`,
        });
      }

      try {
        return parseThreadsSearchResponse(body);
      } catch (err) {
        const msg = err instanceof ThreadsResponseValidationError ? err.message : (err as Error).message;
        throw new ThreadsApiError({
          category: 'PARSER_SCHEMA',
          code: 'PARSER_SCHEMA',
          retryable: false,
          retryAfterSeconds: null,
          status: response.status,
          safeMessage: `threads response schema mismatch: ${msg.slice(0, 200)}`,
        });
      }
    } finally {
      clearTimeout(timeoutTimer);
      signal.removeEventListener('abort', onParentAbort);
    }
  }

  private buildUrl(params: KeywordSearchParams): string {
    const base = `${this.config.apiBaseUrl.replace(/\/$/, '')}/${this.config.apiVersion.replace(/^\//, '')}/keyword_search`;
    const u = new URL(base);
    u.searchParams.set('q', params.q);
    u.searchParams.set('search_type', params.searchType ?? 'RECENT');
    u.searchParams.set('search_mode', params.searchMode ?? 'KEYWORD');
    u.searchParams.set('limit', String(Math.max(1, Math.min(100, params.limit))));
    if (params.since !== undefined) u.searchParams.set('since', String(params.since));
    if (params.until !== undefined) u.searchParams.set('until', String(params.until));
    const fields = params.fields ?? DEFAULT_FIELDS;
    u.searchParams.set('fields', fields.join(','));
    u.searchParams.set('access_token', this.config.accessToken);
    return u.toString();
  }

  /** Safe, token-free URL string for logging. */
  safeRequestUrl(params: KeywordSearchParams): string {
    return redactUrl(this.buildUrl(params));
  }
}

function toThreadsErrorInfo(err: unknown): ThreadsErrorInfo {
  if (err instanceof ThreadsApiError) return err.info;
  return classifyNetworkError(err);
}

/** Re-export for tests that need to inspect posts. */
export type { ThreadsPost };
