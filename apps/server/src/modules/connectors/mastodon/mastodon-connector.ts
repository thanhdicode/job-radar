import type { ConnectorHealth, ConnectorState } from '@job-radar/contracts';
import type { MastodonInstance } from '@job-radar/config';
import type { Logger } from '@job-radar/observability';
import type { ProcessDeps } from '@job-radar/core';
import type { StreamingCheckpointStore } from '../shared/checkpoint-store.js';
import type { MastodonMetrics } from './mastodon-metrics.js';
import { setMastodonStateGauge } from './mastodon-metrics.js';
import { MastodonInstanceConnector } from './mastodon-instance-connector.js';
import type { MastodonInstanceConnectorConfig } from './mastodon-instance-connector.js';

export interface MastodonConnectorConfig {
  sourceId: string;
  instances: MastodonInstance[];
  connectTimeoutMs: number;
  idleTimeoutMs: number;
  reconnectMinMs: number;
  reconnectMaxMs: number;
  maxEventBytes: number;
  includeReblogs: boolean;
}

export interface MastodonConnectorDeps {
  metrics: MastodonMetrics;
  checkpoint: StreamingCheckpointStore;
  process: ProcessDeps;
  logger: Logger;
  fetchImpl?: typeof fetch;
  /** Optional fixed streaming URL per instance id (tests). */
  streamingBaseUrlOverrides?: ReadonlyMap<string, string>;
}

/**
 * Aggregate Mastodon connector.
 *
 * Spawns one isolated `MastodonInstanceConnector` per configured instance. If
 * one instance fails, the rest continue. Aggregate health is RUNNING only when
 * at least one enabled instance is RUNNING; FAILED only when all enabled
 * instances have terminal failures.
 */
export class MastodonConnector {
  private readonly cfg: MastodonConnectorConfig;
  private readonly deps: MastodonConnectorDeps;
  private readonly instances: MastodonInstanceConnector[] = [];
  private state: ConnectorState = 'STARTING';

  constructor(cfg: MastodonConnectorConfig, deps: MastodonConnectorDeps) {
    this.cfg = cfg;
    this.deps = deps;
  }

  getState(): ConnectorState {
    return this.state;
  }

  health(): ConnectorHealth {
    this.recomputeState();
    const perInstance = this.instances.map((i) => ({ id: i.instanceId, ...i.health() }));
    return {
      state: this.state,
      sourceId: this.cfg.sourceId,
      instances: perInstance,
    };
  }

  async start(): Promise<void> {
    if (this.state === 'RUNNING' || this.state === 'CONNECTING') return;
    this.setState('CONNECTING');
    const starts: Promise<void>[] = [];
    for (const instance of this.cfg.instances) {
      if (!instance.enabled) continue;
      const connectorCfg: MastodonInstanceConnectorConfig = {
        instance,
        sourceId: this.cfg.sourceId,
        ...(this.deps.streamingBaseUrlOverrides?.get(instance.id)
          ? { streamingBaseUrlOverride: this.deps.streamingBaseUrlOverrides.get(instance.id) as string }
          : {}),
      };
      const connector = new MastodonInstanceConnector(
        connectorCfg,
        {
          metrics: this.deps.metrics,
          checkpoint: this.deps.checkpoint,
          process: this.deps.process,
          logger: this.deps.logger,
          fetchImpl: this.deps.fetchImpl,
          connectTimeoutMs: this.cfg.connectTimeoutMs,
          idleTimeoutMs: this.cfg.idleTimeoutMs,
          reconnectMinMs: this.cfg.reconnectMinMs,
          reconnectMaxMs: this.cfg.reconnectMaxMs,
          maxEventBytes: this.cfg.maxEventBytes,
          includeReblogs: this.cfg.includeReblogs,
        },
      );
      this.instances.push(connector);
      starts.push(
        connector.start().catch((err) => {
          this.deps.logger.warn(
            { instanceId: instance.id, err: err instanceof Error ? err.message : String(err) },
            'mastodon instance start failed',
          );
        }),
      );
    }
    await Promise.allSettled(starts);
    this.recomputeState();
  }

  async stop(reason: string): Promise<void> {
    this.setState('STOPPED');
    await Promise.allSettled(this.instances.map((i) => i.stop(reason)));
  }

  private setState(state: ConnectorState): void {
    this.state = state;
    setMastodonStateGauge(this.deps.metrics, state);
  }

  private recomputeState(): void {
    const enabled = this.instances;
    if (enabled.length === 0) {
      this.setState('FAILED');
      return;
    }
    const terminal = new Set(['AUTH_REQUIRED', 'FAILED', 'STOPPED']);
    const allTerminal = enabled.every((i) => terminal.has(i.getState()));
    const anyRunning = enabled.some((i) => i.getState() === 'RUNNING');
    const anyReconnecting = enabled.some((i) => i.getState() === 'RECONNECTING');
    const anyConnecting = enabled.some((i) => i.getState() === 'CONNECTING');
    if (anyRunning) {
      this.setState('RUNNING');
    } else if (anyReconnecting) {
      this.setState('RECONNECTING');
    } else if (anyConnecting) {
      this.setState('CONNECTING');
    } else if (allTerminal) {
      this.setState('FAILED');
    } else {
      this.setState('DEGRADED');
    }
  }
}
