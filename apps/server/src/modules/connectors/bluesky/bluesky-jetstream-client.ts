import type { Logger } from '@job-radar/observability';
import { computeBackoff, sleep } from '../shared/reconnect-backoff.js';
import type { BlueskyMetrics } from './bluesky-metrics.js';
import { BlueskyError, classifyWebSocketClose, classifyNetworkError } from './bluesky-errors.js';

/**
 * Bluesky Jetstream WebSocket client.
 *
 * - Subscribes only to `app.bsky.feed.post`.
 * - Reconnects with bounded exponential backoff + full jitter.
 * - Active-passive endpoint failover: one endpoint is primary; on repeated
 *   failures the client rotates through the configured list.
 * - Idle watchdog: if no message arrives within the timeout, the socket is
 *   closed and reconnected.
 * - Clean shutdown via AbortSignal: no dangling timers or reconnect loops.
 */

export interface JetstreamClientConfig {
  /** Ordered list of Jetstream endpoint URLs. */
  urls: string[];
  /** Maximum bytes for a single JSON frame. */
  maxEventBytes: number;
  connectTimeoutMs: number;
  idleTimeoutMs: number;
  reconnectMinMs: number;
  reconnectMaxMs: number;
  /** Resume cursor safety overlap in microseconds. */
  cursorOverlapUs: number;
}

export interface CursorProvider {
  get(): number | null;
  set(cursorUs: number): void;
}

export interface JetstreamClientDeps {
  metrics: BlueskyMetrics;
  logger: Logger;
  cursor: CursorProvider;
  /** Override WebSocket constructor (tests). */
  webSocketImpl?: typeof WebSocket | undefined;
}

export interface JetstreamMessage {
  /** Raw JSON text delivered by the WebSocket. */
  text: string;
  /** Endpoint that delivered the message. */
  endpointId: string;
}

export class JetstreamClient {
  private readonly cfg: JetstreamClientConfig;
  private readonly deps: JetstreamClientDeps;
  private abortController: AbortController | null = null;
  private ws: WebSocket | null = null;
  private endpointIndex = 0;
  private consecutiveFailures = 0;
  private running = false;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(cfg: JetstreamClientConfig, deps: JetstreamClientDeps) {
    this.cfg = cfg;
    this.deps = deps;
  }

  get currentEndpointId(): string {
    return this.endpointHost(this.cfg.urls[this.endpointIndex] ?? this.cfg.urls[0]!);
  }

  isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.abortController = new AbortController();
    // Start the reconnect loop in the background; it runs until stop() aborts.
    this.runLoop().catch((err) => {
      this.deps.logger.error(
        { err: err instanceof Error ? err.message : String(err) },
        'jetstream client loop ended unexpectedly',
      );
    });
  }

  async stop(reason: string): Promise<void> {
    if (!this.running) return;
    this.running = false;
    this.deps.logger.info({ reason }, 'jetstream client stopping');
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.close(1000, reason);
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
    this.abortController?.abort();
    this.deps.metrics.connected.labels(this.currentEndpointId).set(0);
  }

  private async runLoop(): Promise<void> {
    const signal = this.abortController!.signal;
    while (this.running && !signal.aborted) {
      try {
        await this.connectOnce();
        this.consecutiveFailures = 0;
      } catch (err) {
        if (!this.running || signal.aborted) return;
        this.consecutiveFailures++;
        const info = err instanceof BlueskyError ? err.info : classifyNetworkError(err);
        const endpointId = this.currentEndpointId;
        this.deps.metrics.connectionErrorsTotal.labels(endpointId, info.category).inc();
        this.deps.logger.warn(
          {
            endpointId,
            consecutiveFailures: this.consecutiveFailures,
            category: info.category,
            retryable: info.retryable,
          },
          'jetstream connection failed',
        );
        if (!info.retryable) {
          throw err;
        }
        const attempt = Math.max(0, this.consecutiveFailures - 1);
        const { delayMs } = computeBackoff(attempt, {
          baseMs: this.cfg.reconnectMinMs,
          maxMs: this.cfg.reconnectMaxMs,
        });
        if (this.consecutiveFailures >= 3 && this.cfg.urls.length > 1) {
          this.rotateEndpoint();
        }
        await sleep(delayMs, signal);
      }
    }
  }

  private async connectOnce(): Promise<void> {
    const signal = this.abortController!.signal;
    const endpointId = this.currentEndpointId;
    const url = this.buildUrl();
    this.deps.logger.info({ endpointId, url: url.split('?')[0] }, 'jetstream connecting');

    const Ws = this.deps.webSocketImpl ?? WebSocket;
    const ws = new Ws(url);
    this.ws = ws;

    return new Promise<void>((resolve, reject) => {
      let settled = false;

      const cleanup = (): void => {
        if (this.connectTimer) {
          clearTimeout(this.connectTimer);
          this.connectTimer = null;
        }
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
      };

      this.connectTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          cleanup();
          try {
            ws.close(1000, 'connect timeout');
          } catch {
            /* ignore */
          }
          reject(
            new BlueskyError({
              category: 'TRANSIENT_NETWORK',
              code: 'TRANSIENT_NETWORK',
              retryable: true,
              endpointId,
              safeMessage: `Jetstream connect timeout to ${endpointId}`,
            }),
          );
        }
      }, this.cfg.connectTimeoutMs);

      const onMessage = (event: MessageEvent): void => {
        this.resetIdleTimer(ws);
        if (typeof event.data !== 'string') {
          this.deps.metrics.invalidEventsTotal.labels(endpointId).inc();
          return;
        }
        const text = event.data as string;
        if (text.length > this.cfg.maxEventBytes) {
          this.deps.metrics.invalidEventsTotal.labels(endpointId).inc();
          this.deps.logger.warn(
            { endpointId, bytes: text.length },
            'jetstream frame too large; closing',
          );
          ws.close(1009, 'frame too large');
          return;
        }
        this.deps.metrics.eventsTotal.labels(endpointId, 'message').inc();
        this.deps.metrics.lastEventTimestamp.labels(endpointId).set(Date.now() / 1000);
        this.onMessage?.({ text, endpointId });
      };

      ws.onopen = () => {
        this.deps.metrics.connected.labels(endpointId).set(1);
      };

      ws.onmessage = onMessage;

      ws.onerror = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(
          new BlueskyError({
            category: 'TRANSIENT_NETWORK',
            code: 'TRANSIENT_NETWORK',
            retryable: true,
            endpointId,
            safeMessage: `Jetstream WebSocket error on ${endpointId}`,
          }),
        );
      };

      ws.onclose = (event: CloseEvent) => {
        this.deps.metrics.connected.labels(endpointId).set(0);
        if (!settled) {
          settled = true;
          cleanup();
          reject(new BlueskyError(classifyWebSocketClose(event.code, event.reason)));
          return;
        }
        // Connection was established and then closed; the outer loop will reconnect.
        this.deps.metrics.reconnectsTotal.labels(endpointId, 'close').inc();
        resolve();
      };

      signal.addEventListener(
        'abort',
        () => {
          if (!settled) {
            settled = true;
            cleanup();
            reject(new BlueskyError(classifyNetworkError(new Error('aborted'))));
          }
          try {
            ws.close(1000, 'aborted');
          } catch {
            /* ignore */
          }
        },
        { once: true },
      );
    });
  }

  /** Hook used by the connector to receive parsed messages. Set after start. */
  onMessage: ((msg: JetstreamMessage) => void) | null = null;

  private buildUrl(): string {
    const url = new URL(this.cfg.urls[this.endpointIndex]!);
    url.searchParams.set('wantedCollections', 'app.bsky.feed.post');
    const cursor = this.deps.cursor.get();
    if (cursor !== null) {
      url.searchParams.set('cursor', String(Math.max(0, cursor - this.cfg.cursorOverlapUs)));
    }
    return url.toString();
  }

  private endpointHost(url: string): string {
    try {
      return new URL(url).hostname;
    } catch {
      return 'unknown';
    }
  }

  private rotateEndpoint(): void {
    this.endpointIndex = (this.endpointIndex + 1) % this.cfg.urls.length;
    this.deps.logger.info(
      { endpointId: this.currentEndpointId },
      'jetstream rotating to next endpoint',
    );
 }

  private clearTimers(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
  }

  private resetIdleTimer(ws: WebSocket): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (!this.running) return;
    this.idleTimer = setTimeout(() => {
      this.deps.logger.warn(
        { endpointId: this.currentEndpointId, idleMs: this.cfg.idleTimeoutMs },
        'jetstream idle timeout; closing socket',
      );
      try {
        ws.close(1000, 'idle timeout');
      } catch {
        /* ignore */
      }
    }, this.cfg.idleTimeoutMs);
  }
}
