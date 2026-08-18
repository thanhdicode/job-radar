import type { Logger } from '@job-radar/observability';
import { computeBackoff, sleep } from '../shared/reconnect-backoff.js';
import type { MastodonMetrics } from './mastodon-metrics.js';
import { MastodonError, classifyNetworkError, classifyHttpStatus } from './mastodon-errors.js';
import type { MastodonStatus } from './mastodon-types.js';

/**
 * Mastodon streaming client using Server-Sent Events over fetch.
 *
 * - Uses the official `/api/v1/streaming/{stream}` endpoint.
 * - Sends the bearer token in an `Authorization` header (never in the URL).
 * - Reconnects with bounded exponential backoff + jitter.
 * - Idle watchdog closes the stream if no keep-alive arrives.
 * - Clean shutdown via AbortSignal.
 */

export interface MastodonStreamConfig {
  instanceId: string;
  /** Full streaming base URL returned by discovery, e.g. `https://mastodon.social/api/v1/streaming`. */
  streamingBaseUrl: string;
  accessToken: string;
  stream: string;
  connectTimeoutMs: number;
  idleTimeoutMs: number;
  reconnectMinMs: number;
  reconnectMaxMs: number;
  maxEventBytes: number;
}

export interface MastodonStreamMessage {
  event: string;
  data: MastodonStatus;
}

export interface MastodonSseClientDeps {
  metrics: MastodonMetrics;
  logger: Logger;
  fetchImpl?: typeof fetch | undefined;
}

export class MastodonSseClient {
  private readonly cfg: MastodonStreamConfig;
  private readonly deps: MastodonSseClientDeps;
  private abortController: AbortController | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private running = false;
  private consecutiveFailures = 0;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(cfg: MastodonStreamConfig, deps: MastodonSseClientDeps) {
    this.cfg = cfg;
    this.deps = deps;
  }

  get instanceId(): string {
    return this.cfg.instanceId;
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.abortController = new AbortController();
    this.runLoop().catch((err) => {
      this.deps.logger.error(
        { err: err instanceof Error ? err.message : String(err) },
        'mastodon sse client loop ended unexpectedly',
      );
    });
  }

  async stop(reason: string): Promise<void> {
    if (!this.running) return;
    this.running = false;
    this.deps.logger.info({ reason, instanceId: this.instanceId }, 'mastodon sse stopping');
    this.clearIdleTimer();
    this.abortController?.abort();
    if (this.reader) {
      try {
        await this.reader.cancel(reason);
      } catch {
        /* ignore */
      }
      this.reader = null;
    }
    this.deps.metrics.connections.labels(this.instanceId).set(0);
  }

  /** Hook used by the connector to receive parsed streaming events. */
  onMessage: ((msg: MastodonStreamMessage) => void) | null = null;

  /** Hook used by the connector to observe terminal/retryable connection errors. */
  onError: ((err: unknown) => void) | null = null;

  private async runLoop(): Promise<void> {
    const signal = this.abortController!.signal;
    while (this.running && !signal.aborted) {
      try {
        await this.connectOnce();
        this.consecutiveFailures = 0;
      } catch (err) {
        if (!this.running || signal.aborted) return;
        this.consecutiveFailures++;
        const info = err instanceof MastodonError ? err.info : classifyNetworkError(err, this.instanceId);
        this.deps.metrics.connectionErrorsTotal.labels(this.instanceId).inc();
        if (info.category === 'AUTH_INVALID' || info.category === 'PERMISSION_DENIED') {
          this.deps.metrics.authErrorsTotal.labels(this.instanceId).inc();
        }
        if (info.category === 'RATE_LIMITED') {
          this.deps.metrics.rateLimitsTotal.labels(this.instanceId).inc();
        }
        this.deps.logger.warn(
          {
            instanceId: this.instanceId,
            consecutiveFailures: this.consecutiveFailures,
            category: info.category,
            retryable: info.retryable,
          },
          'mastodon stream connection failed',
        );
        this.onError?.(err);
        if (!info.retryable) {
          throw err;
        }
        const attempt = Math.max(0, this.consecutiveFailures - 1);
        const { delayMs } = computeBackoff(attempt, {
          baseMs: this.cfg.reconnectMinMs,
          maxMs: this.cfg.reconnectMaxMs,
        });
        await sleep(delayMs, signal);
      }
    }
  }

  private async connectOnce(): Promise<void> {
    const signal = this.abortController!.signal;
    const url = this.buildUrl();
    this.deps.logger.info({ instanceId: this.instanceId, stream: this.cfg.stream }, 'mastodon sse connecting');

    const fetchImpl = this.deps.fetchImpl ?? globalThis.fetch;
    const timeoutController = new AbortController();
    const connectTimer = setTimeout(() => timeoutController.abort(), this.cfg.connectTimeoutMs);
    const onParentAbort = () => timeoutController.abort();
    signal.addEventListener('abort', onParentAbort, { once: true });

    let response: Response;
    try {
      response = await fetchImpl(url, {
        headers: {
          Accept: 'text/event-stream',
          Authorization: `Bearer ${this.cfg.accessToken}`,
        },
        signal: timeoutController.signal,
      });
    } catch (err) {
      if (signal.aborted) {
        const aborted = new MastodonError({
          category: 'ABORTED',
          code: 'TRANSIENT_NETWORK',
          retryable: false,
          instanceId: this.instanceId,
          safeMessage: `Mastodon SSE connection aborted for ${this.instanceId}`,
        });
        this.onError?.(aborted);
        throw aborted;
      }
      const networkError = new MastodonError(classifyNetworkError(err, this.instanceId));
      this.onError?.(networkError);
      throw networkError;
    } finally {
      clearTimeout(connectTimer);
      signal.removeEventListener('abort', onParentAbort);
    }

    if (!response.ok) {
      throw new MastodonError(classifyHttpStatus(response.status, this.instanceId));
    }

    if (!response.body) {
      throw new MastodonError({
        category: 'TRANSIENT_NETWORK',
        code: 'TRANSIENT_NETWORK',
        retryable: true,
        instanceId: this.instanceId,
        safeMessage: `Mastodon SSE response had no body for ${this.instanceId}`,
      });
    }

    this.deps.metrics.connections.labels(this.instanceId).set(1);
    this.deps.metrics.reconnectsTotal.labels(this.instanceId, 'connected').inc();

    this.reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let currentEvent = '';

    while (this.running && !signal.aborted) {
      let readResult: ReadableStreamReadResult<Uint8Array>;
      try {
        readResult = await this.reader.read();
      } catch (err) {
        if (signal.aborted) {
          throw new MastodonError({
            category: 'ABORTED',
            code: 'TRANSIENT_NETWORK',
            retryable: false,
            instanceId: this.instanceId,
            safeMessage: `Mastodon SSE read aborted for ${this.instanceId}`,
          });
        }
        throw new MastodonError(classifyNetworkError(err, this.instanceId));
      }
      if (readResult.done) {
        this.deps.metrics.connections.labels(this.instanceId).set(0);
        this.deps.metrics.reconnectsTotal.labels(this.instanceId, 'close').inc();
        return;
      }

      this.resetIdleTimer();
      const chunk = decoder.decode(readResult.value, { stream: true });
      buffer += chunk;

      // Mastodon events are line-delimited. Process complete lines.
      let lineEnd: number;
      while ((lineEnd = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, lineEnd).trim();
        buffer = buffer.slice(lineEnd + 1);
        if (line === '') {
          // End of event — dispatch if we have data.
          if (currentEvent && currentEvent !== '') {
            this.dispatchEvent(currentEvent);
            currentEvent = '';
          }
          continue;
        }
        if (line.startsWith(':')) {
          // Comment / keep-alive — ignore.
          continue;
        }
        if (line.startsWith('data:')) {
          const payload = line.slice(5).trimStart();
          if (currentEvent.length > 0) {
            currentEvent += '\n';
          }
          currentEvent += payload;
          if (currentEvent.length > this.cfg.maxEventBytes) {
            this.deps.metrics.invalidEventsTotal.labels(this.instanceId).inc();
            this.deps.logger.warn(
              { instanceId: this.instanceId, bytes: currentEvent.length },
              'mastodon sse event exceeded max bytes; discarding',
            );
            currentEvent = '';
          }
        }
        // We ignore event: lines because Mastodon streams one event type per
        // subscription endpoint and the payload tells us what it is.
      }
    }
  }

  private dispatchEvent(payload: string): void {
    if (payload.length === 0) return;
    this.deps.metrics.eventsTotal.labels(this.instanceId, this.cfg.stream).inc();
    this.deps.metrics.lastEventTimestamp.labels(this.instanceId).set(Date.now() / 1000);

    let data: unknown;
    try {
      data = JSON.parse(payload);
    } catch {
      this.deps.metrics.invalidEventsTotal.labels(this.instanceId).inc();
      return;
    }

    // Mastodon streaming payloads for the public timeline are Status objects.
    this.onMessage?.({ event: 'update', data: data as MastodonStatus });
  }

  private buildUrl(): string {
    const base = this.cfg.streamingBaseUrl.replace(/\/$/, '');
    return `${base}/${encodeURIComponent(this.cfg.stream)}`;
  }

  private resetIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (!this.running) return;
    this.idleTimer = setTimeout(() => {
      this.deps.logger.warn(
        { instanceId: this.instanceId, idleMs: this.cfg.idleTimeoutMs },
        'mastodon sse idle timeout; cancelling reader',
      );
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
