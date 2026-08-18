import type { Logger } from '@job-radar/observability';
import { computeBackoff, sleep } from '../shared/reconnect-backoff.js';
import type { XMetrics } from './x-metrics.js';
import type { XStreamEvent } from './x-types.js';
import { parseXStreamEvent } from './x-schemas.js';
import { XApiError, classifyHttpStatus, classifyNetworkError } from './x-errors.js';

export interface XStreamClientConfig {
  apiBaseUrl: string;
  bearerToken: string;
  connectTimeoutMs: number;
  idleTimeoutMs: number;
  reconnectMinMs: number;
  reconnectMaxMs: number;
  maxEventBytes: number;
}

export interface XStreamClientDeps {
  metrics: XMetrics;
  logger: Logger;
  fetchImpl?: typeof fetch;
}

export type XStreamFrame =
  | { kind: 'keepalive' }
  | { kind: 'event'; event: XStreamEvent }
  | { kind: 'invalid'; reason: string };

export class XStreamClient {
  private readonly fetchImpl: typeof fetch;
  private abortController: AbortController | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private running = false;
  private consecutiveFailures = 0;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  onEvent: ((event: XStreamEvent) => void) | null = null;
  onError: ((err: unknown) => void) | null = null;

  constructor(
    private readonly cfg: XStreamClientConfig,
    private readonly deps: XStreamClientDeps,
  ) {
    this.fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.abortController = new AbortController();
    this.runLoop().catch((err) => {
      this.deps.logger.error(
        { err: err instanceof Error ? err.message : String(err) },
        'X stream loop ended unexpectedly',
      );
    });
  }

  async stop(reason: string): Promise<void> {
    if (!this.running) return;
    this.running = false;
    this.clearIdleTimer();
    this.abortController?.abort();
    if (this.reader) {
      await this.reader.cancel(reason).catch(() => {});
      this.reader = null;
    }
    this.deps.metrics.connected.set(0);
  }

  private async runLoop(): Promise<void> {
    const signal = this.abortController!.signal;
    while (this.running && !signal.aborted) {
      try {
        await this.connectOnce();
        this.consecutiveFailures = 0;
        if (this.running && !signal.aborted) {
          this.deps.metrics.streamReconnectsTotal.labels('close').inc();
        }
      } catch (err) {
        if (!this.running || signal.aborted) return;
        this.consecutiveFailures++;
        const info = err instanceof XApiError ? err.info : classifyNetworkError(err);
        this.deps.metrics.streamErrorsTotal.labels(info.category).inc();
        if (info.category === 'AUTH_REQUIRED' || info.category === 'FORBIDDEN') {
          this.deps.metrics.authErrorsTotal.inc();
        }
        if (info.category === 'RATE_LIMITED') {
          this.deps.metrics.rateLimitsTotal.inc();
        }
        this.onError?.(err);
        if (!info.retryable) return;
        const retryAfterMs = info.rateLimit?.retryAfterSeconds
          ? info.rateLimit.retryAfterSeconds * 1000
          : 0;
        const { delayMs } = computeBackoff(Math.max(0, this.consecutiveFailures - 1), {
          baseMs: this.cfg.reconnectMinMs,
          maxMs: this.cfg.reconnectMaxMs,
        });
        await sleep(Math.max(retryAfterMs, delayMs), signal);
      }
    }
  }

  private async connectOnce(): Promise<void> {
    const signal = this.abortController!.signal;
    const url = this.streamUrl();
    const timeoutController = new AbortController();
    const timer = setTimeout(() => timeoutController.abort(), this.cfg.connectTimeoutMs);
    const onParentAbort = () => timeoutController.abort();
    signal.addEventListener('abort', onParentAbort, { once: true });
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${this.cfg.bearerToken}`,
        },
        signal: timeoutController.signal,
      });
    } catch (err) {
      throw new XApiError(classifyNetworkError(signal.aborted ? new Error('aborted') : err));
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onParentAbort);
    }

    if (!response.ok) {
      throw new XApiError(classifyHttpStatus(response.status, response.headers));
    }
    if (!response.body) {
      throw new XApiError({
        category: 'TRANSIENT_NETWORK',
        retryable: true,
        status: response.status,
        safeMessage: 'X stream response had no body',
      });
    }

    this.deps.metrics.connected.set(1);
    this.deps.metrics.streamConnectionsTotal.inc();
    this.reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    this.resetIdleTimer();

    while (this.running && !signal.aborted) {
      const read = await this.reader.read();
      if (read.done) {
        this.deps.metrics.connected.set(0);
        return;
      }
      this.resetIdleTimer();
      buffer += decoder.decode(read.value, { stream: true });
      let lineEnd: number;
      while ((lineEnd = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, lineEnd).replace(/\r$/, '');
        buffer = buffer.slice(lineEnd + 1);
        const frame = parseXStreamLine(line, this.cfg.maxEventBytes);
        this.deps.metrics.lastEventTimestamp.set(Date.now() / 1000);
        if (frame.kind === 'keepalive') continue;
        if (frame.kind === 'invalid') {
          this.deps.metrics.invalidEventsTotal.inc();
          this.deps.logger.warn({ reason: frame.reason }, 'invalid X stream frame dropped');
          continue;
        }
        this.onEvent?.(frame.event);
      }
    }
  }

  private streamUrl(): string {
    const url = new URL(`${this.cfg.apiBaseUrl.replace(/\/$/, '')}/2/tweets/search/stream`);
    url.searchParams.set('tweet.fields', [
      'id',
      'text',
      'author_id',
      'created_at',
      'lang',
      'conversation_id',
      'edit_history_tweet_ids',
    ].join(','));
    url.searchParams.set('expansions', 'author_id');
    url.searchParams.set('user.fields', 'id,username,name');
    return url.toString();
  }

  private resetIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (!this.running) return;
    this.idleTimer = setTimeout(() => {
      this.reader?.cancel('idle timeout').catch(() => {});
    }, this.cfg.idleTimeoutMs);
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }
}

export function parseXStreamLine(line: string, maxEventBytes: number): XStreamFrame {
  if (line.trim() === '') return { kind: 'keepalive' };
  if (line.length > maxEventBytes) return { kind: 'invalid', reason: 'oversized_event' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return { kind: 'invalid', reason: 'malformed_json' };
  }
  try {
    return { kind: 'event', event: parseXStreamEvent(parsed) };
  } catch {
    return { kind: 'invalid', reason: 'schema_mismatch' };
  }
}

