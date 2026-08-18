import type { Logger } from '@job-radar/observability';
import type { ConnectorHealth, ConnectorState } from '@job-radar/contracts';
import { processOpportunity, type ProcessDeps } from '@job-radar/core';
import type { MastodonMetrics } from './mastodon-metrics.js';
import { setMastodonStateGauge } from './mastodon-metrics.js';
import type { MastodonInstance } from '@job-radar/config';
import { MastodonSseClient } from './mastodon-sse-client.js';
import { discoverStreamingUrl } from './mastodon-discovery.js';
import { parseMastodonStatus, type MastodonStatus } from './mastodon-types.js';
import { mapMastodonStatus } from './mastodon-mapper.js';
import { likelyOpportunityCandidate } from '../shared/candidate-gate.js';
import type { StreamingCheckpointStore, StreamingCheckpoint } from '../shared/checkpoint-store.js';
import { MastodonError, classifyNetworkError } from './mastodon-errors.js';

export interface MastodonInstanceConnectorConfig {
  instance: MastodonInstance;
  sourceId: string;
  /** Optional fixed streaming base URL, bypassing discovery (tests). */
  streamingBaseUrlOverride?: string;
}

export interface MastodonInstanceConnectorDeps {
  metrics: MastodonMetrics;
  checkpoint: StreamingCheckpointStore;
  process: ProcessDeps;
  logger: Logger;
  fetchImpl?: typeof fetch | undefined;
  connectTimeoutMs: number;
  idleTimeoutMs: number;
  reconnectMinMs: number;
  reconnectMaxMs: number;
  maxEventBytes: number;
  includeReblogs: boolean;
}

interface InstanceCheckpoint {
  lastEventAt?: string;
}

interface MastodonAggregateCheckpoint extends StreamingCheckpoint {
  instances?: Record<string, InstanceCheckpoint>;
}

/**
 * One streaming connector per configured Mastodon instance.
 *
 * - Discovers the streaming URL via `/api/v1/instance`.
 * - Connects to the configured stream (e.g. `public`).
 * - Validates every SSE payload, drops non-Status and malformed events.
 * - Runs plain-text candidates through the shared CandidateGate.
 * - Maps candidates to the canonical event and hands them to processOpportunity.
 * - Isolated: one broken instance cannot stop another.
 */
export class MastodonInstanceConnector {
  private readonly cfg: MastodonInstanceConnectorConfig;
  private readonly deps: MastodonInstanceConnectorDeps;
  private state: ConnectorState = 'STARTING';
  private client: MastodonSseClient | null = null;
  private lastSuccessAt: string | null = null;
  private lastErrorAt: string | null = null;
  private lastErrorCategory: string | null = null;
  private lastEventAt: string | null = null;
  private stopped = false;

  constructor(cfg: MastodonInstanceConnectorConfig, deps: MastodonInstanceConnectorDeps) {
    this.cfg = cfg;
    this.deps = deps;
  }

  get instanceId(): string {
    return this.cfg.instance.id;
  }

  getState(): ConnectorState {
    return this.state;
  }

  private setState(state: ConnectorState): void {
    this.state = state;
    setMastodonStateGauge(this.deps.metrics, state);
  }

  health(): ConnectorHealth {
    return {
      state: this.state,
      sourceId: this.cfg.sourceId,
      ...(this.lastSuccessAt !== null ? { lastSuccessAt: this.lastSuccessAt } : {}),
      ...(this.lastErrorAt !== null ? { lastErrorAt: this.lastErrorAt } : {}),
      ...(this.lastErrorCategory !== null ? { reasonCode: this.lastErrorCategory } : {}),
      ...(this.lastEventAt !== null ? { lastEventAt: this.lastEventAt } : {}),
    };
  }

  async start(): Promise<void> {
    if (this.state === 'RUNNING' || this.state === 'CONNECTING') return;
    this.setState('CONNECTING');

    let streamingBaseUrl: string;
    try {
      if (this.cfg.streamingBaseUrlOverride) {
        streamingBaseUrl = this.cfg.streamingBaseUrlOverride;
      } else {
        const discoveryDeps = {
          logger: this.deps.logger,
          ...(this.deps.fetchImpl ? { fetchImpl: this.deps.fetchImpl } : {}),
        };
        const discovery = await discoverStreamingUrl(
          this.cfg.instance.baseUrl,
          this.cfg.instance.accessToken,
          discoveryDeps,
        );
        streamingBaseUrl = discovery.streamingBaseUrl;
      }
    } catch (err) {
      this.recordError(err);
      // Do not rethrow: the aggregate connector must keep other instances alive.
      return;
    }

    const stream = this.cfg.instance.streams[0] ?? 'public';
    this.client = new MastodonSseClient(
      {
        instanceId: this.instanceId,
        streamingBaseUrl,
        accessToken: this.cfg.instance.accessToken,
        stream,
        connectTimeoutMs: this.deps.connectTimeoutMs,
        idleTimeoutMs: this.deps.idleTimeoutMs,
        reconnectMinMs: this.deps.reconnectMinMs,
        reconnectMaxMs: this.deps.reconnectMaxMs,
        maxEventBytes: this.deps.maxEventBytes,
      },
      {
        metrics: this.deps.metrics,
        logger: this.deps.logger,
        ...(this.deps.fetchImpl ? { fetchImpl: this.deps.fetchImpl } : {}),
      },
    );

    this.client.onMessage = (msg) => {
      void this.handleMessage(msg.data);
    };
    this.client.onError = (err) => {
      this.recordError(err);
    };

    await this.client.start();
    this.setState('RUNNING');
    this.recordSuccess('connected');
  }

  async stop(reason: string): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    this.setState('STOPPED');
    if (this.client) {
      await this.client.stop(reason);
      this.client = null;
    }
  }

  private async handleMessage(data: MastodonStatus): Promise<void> {
    const status = parseMastodonStatus(data);
    if (!status) {
      this.deps.metrics.invalidEventsTotal.labels(this.instanceId).inc();
      return;
    }

    this.lastEventAt = new Date().toISOString();
    this.recordSuccess('event');

    const event = mapMastodonStatus(status, {
      sourceId: this.cfg.sourceId,
      instanceId: this.instanceId,
      receivedAt: new Date(),
      includeReblogs: this.deps.includeReblogs,
    });

    if (!event) {
      // Reblog ignored or otherwise unprocessable.
      return;
    }

    if (!likelyOpportunityCandidate(event.content.textOriginal)) {
      return;
    }

    this.deps.metrics.candidatesTotal.labels(this.instanceId).inc();

    try {
      const result = await processOpportunity(event, this.deps.process);
      void result;
      this.deps.metrics.ingestedTotal.labels(this.instanceId).inc();
      this.observeLag(status);
    } catch (err) {
      this.deps.logger.warn(
        { instanceId: this.instanceId, err: err instanceof Error ? err.message : String(err) },
        'mastodon processOpportunity failed',
      );
      this.recordError(err);
    }

    await this.saveCheckpoint();
  }

  private observeLag(status: MastodonStatus): void {
    const createdAt = Date.parse(status.created_at);
    if (!Number.isFinite(createdAt)) return;
    const lag = Math.max(0, (Date.now() - createdAt) / 1000);
    this.deps.metrics.eventLagSeconds.labels(this.instanceId).observe(lag);
  }

  private recordSuccess(kind: 'connected' | 'event'): void {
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
    if (kind === 'connected') {
      this.deps.logger.info({ instanceId: this.instanceId }, 'mastodon instance connected');
    }
  }

  private recordError(err: unknown): void {
    this.lastErrorAt = new Date().toISOString();
    if (err instanceof MastodonError) {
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
      const info = classifyNetworkError(err, this.instanceId);
      this.setState(info.retryable ? 'RECONNECTING' : 'DEGRADED');
    }
    this.deps.logger.warn(
      { instanceId: this.instanceId, err: err instanceof Error ? err.message : String(err), state: this.state },
      'mastodon instance error',
    );
  }

  private async saveCheckpoint(): Promise<void> {
    const state = await this.deps.checkpoint.load();
    const aggregate = (state ?? {}) as MastodonAggregateCheckpoint;
    aggregate.instances = aggregate.instances ?? {};
    const entry: InstanceCheckpoint = {};
    if (this.lastEventAt) {
      entry.lastEventAt = this.lastEventAt;
    }
    aggregate.instances[this.instanceId] = entry;
    await this.deps.checkpoint.save(aggregate);
  }
}
