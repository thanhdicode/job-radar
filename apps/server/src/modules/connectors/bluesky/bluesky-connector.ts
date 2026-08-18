import type { Logger } from '@job-radar/observability';
import type { ConnectorHealth, ConnectorState } from '@job-radar/contracts';
import { processOpportunity, type ProcessDeps } from '@job-radar/core';
import type { BlueskyMetrics } from './bluesky-metrics.js';
import { setBlueskyStateGauge } from './bluesky-metrics.js';
import { JetstreamClient, type JetstreamMessage } from './bluesky-jetstream-client.js';
import { parseBlueskyPostEvent } from './bluesky.types.js';
import { mapBlueskyPost } from './bluesky-mapper.js';
import { likelyOpportunityCandidate } from '../shared/candidate-gate.js';
import type { StreamingCheckpointStore, CursorProvider } from '../shared/checkpoint-store.js';
import { BlueskyError, classifyNetworkError } from './bluesky-errors.js';

export interface BlueskyConnectorConfig {
  sourceId: string;
}

export interface BlueskyConnectorDeps {
  client: JetstreamClient;
  metrics: BlueskyMetrics;
  checkpoint: StreamingCheckpointStore;
  cursor: CursorProvider;
  process: ProcessDeps;
  logger: Logger;
}

interface BlueskyCheckpointState {
  cursorUs?: number;
}

/**
 * Bluesky Jetstream connector orchestrator.
 *
 * - Receives validated Jetstream events from the WebSocket client.
 * - Immediately drops non-post / non-create / irrelevant events.
 * - Admits candidates through the shared CandidateGate.
 * - Maps each candidate to the canonical event and hands it to processOpportunity.
 * - Persists the Jetstream cursor so restarts resume near the last safe position.
 */
export class BlueskyConnector {
  private readonly cfg: BlueskyConnectorConfig;
  private readonly deps: BlueskyConnectorDeps;
  private state: ConnectorState = 'STARTING';
  private lastSuccessAt: string | null = null;
  private lastErrorAt: string | null = null;
  private lastErrorCategory: string | null = null;
  private processingChain = Promise.resolve();
  private stopped = false;

  constructor(cfg: BlueskyConnectorConfig, deps: BlueskyConnectorDeps) {
    this.cfg = cfg;
    this.deps = deps;
  }

  getState(): ConnectorState {
    return this.state;
  }

  private setState(state: ConnectorState): void {
    this.state = state;
    setBlueskyStateGauge(this.deps.metrics, state);
  }

  health(): ConnectorHealth {
    const base: ConnectorHealth = {
      state: this.state,
      sourceId: this.cfg.sourceId,
      ...(this.lastSuccessAt !== null ? { lastSuccessAt: this.lastSuccessAt } : {}),
      ...(this.lastErrorAt !== null ? { lastErrorAt: this.lastErrorAt } : {}),
      ...(this.lastErrorCategory !== null ? { reasonCode: this.lastErrorCategory } : {}),
    };
    return base;
  }

  async start(): Promise<void> {
    if (this.state === 'RUNNING' || this.state === 'CONNECTING') return;
    this.setState('CONNECTING');
    await this.loadCheckpoint();
    this.deps.client.onMessage = (msg) => {
      this.processingChain = this.processingChain.then(() => this.handleMessage(msg)).catch((err) => {
        this.recordError(err);
      });
    };
    await this.deps.client.start();
  }

  async stop(reason: string): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    this.setState('STOPPED');
    this.deps.logger.info({ reason }, 'bluesky connector stopping');
    await this.deps.client.stop(reason);
    // Flush any in-flight candidate processing before persisting checkpoint.
    await this.processingChain.catch(() => {});
    await this.saveCheckpoint();
  }

  private async loadCheckpoint(): Promise<void> {
    const state = (await this.deps.checkpoint.load()) as BlueskyCheckpointState | undefined;
    if (state && typeof state.cursorUs === 'number') {
      this.deps.cursor.set(state.cursorUs);
    }
  }

  private async saveCheckpoint(): Promise<void> {
    const cursor = this.deps.cursor.get();
    if (cursor === null) return;
    await this.deps.checkpoint.save({ cursorUs: cursor });
  }

  private async handleMessage(msg: JetstreamMessage): Promise<void> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(msg.text);
    } catch {
      this.deps.metrics.invalidEventsTotal.labels(msg.endpointId).inc();
      return;
    }

    const post = parseBlueskyPostEvent(parsed);
    if (!post) {
      this.deps.metrics.invalidEventsTotal.labels(msg.endpointId).inc();
      return;
    }

    this.deps.metrics.postsTotal.labels(msg.endpointId).inc();

    const currentCursor = this.deps.cursor.get() ?? 0;
    if (post.timeUs > currentCursor) {
      this.deps.cursor.set(post.timeUs);
    }

    if (!likelyOpportunityCandidate(post.text)) {
      return;
    }

    this.deps.metrics.candidatesTotal.labels(msg.endpointId).inc();

    const event = mapBlueskyPost(post, {
      sourceId: this.cfg.sourceId,
      endpointId: msg.endpointId,
      receivedAt: new Date(),
    });

    const result = await processOpportunity(event, this.deps.process);
    this.deps.metrics.ingestedTotal.labels(msg.endpointId).inc();
    this.observeLag(post, msg.endpointId);
    this.recordSuccess();

    void result;
    await this.saveCheckpoint();
  }

  private observeLag(post: { createdAt?: string | undefined; timeUs: number }, endpointId: string): void {
    let publishedMs: number | undefined;
    if (post.createdAt) {
      const parsed = Date.parse(post.createdAt);
      if (Number.isFinite(parsed)) publishedMs = parsed;
    }
    if (publishedMs === undefined) {
      // Fallback to Jetstream server timestamp if the record lacks createdAt.
      publishedMs = Math.floor(post.timeUs / 1000);
    }
    const lag = Math.max(0, (Date.now() - publishedMs) / 1000);
    this.deps.metrics.eventLagSeconds.labels(endpointId).observe(lag);
  }

  private recordSuccess(): void {
    this.lastSuccessAt = new Date().toISOString();
    this.lastErrorAt = null;
    this.lastErrorCategory = null;
    if (
      this.state === 'STARTING' ||
      this.state === 'CONNECTING' ||
      this.state === 'DEGRADED' ||
      this.state === 'RECONNECTING'
    ) {
      this.setState('RUNNING');
    }
  }

  private recordError(err: unknown): void {
    this.lastErrorAt = new Date().toISOString();
    if (err instanceof BlueskyError) {
      this.lastErrorCategory = err.category;
      if (err.category === 'AUTH_INVALID' || err.category === 'PERMISSION_DENIED') {
        this.setState('AUTH_REQUIRED');
      } else if (err.retryable) {
        this.setState('RECONNECTING');
      } else {
        this.setState('DEGRADED');
      }
    } else {
      this.lastErrorCategory = 'UNKNOWN';
      const info = classifyNetworkError(err);
      this.setState(info.retryable ? 'RECONNECTING' : 'DEGRADED');
    }
    this.deps.logger.warn(
      { err: err instanceof Error ? err.message : String(err), state: this.state },
      'bluesky connector error',
    );
  }
}
