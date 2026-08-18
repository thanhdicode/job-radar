import type pg from 'pg';
import type { Logger, Registry } from '@job-radar/observability';
import type { MastodonConfig } from '@job-radar/config';
import type { ProcessDeps } from '@job-radar/core';
import type { ConnectorHealthProvider } from '../../health/routes.js';
import { createMastodonMetrics } from './mastodon-metrics.js';
import { MastodonConnector } from './mastodon-connector.js';
import type { MastodonConnectorDeps } from './mastodon-connector.js';
import { PostgresStreamingCheckpointStore } from '../shared/checkpoint-store.js';

export const MASTODON_SOURCE_ID = '00000000-0000-0000-0000-000000000032';

export interface MastodonBootstrapDeps {
  config: MastodonConfig;
  pool: pg.Pool;
  process: ProcessDeps;
  metricsRegistry: Registry;
  logger: Logger;
  sourceId?: string;
  /** When false the runtime is created but not started (tests). */
  autostart?: boolean;
  fetchImpl?: typeof fetch | undefined;
  /** Optional fixed streaming base URL per instance id (tests). */
  streamingBaseUrlOverrides?: ReadonlyMap<string, string> | undefined;
}

export interface MastodonRuntime {
  connector: MastodonConnector;
  metrics: ReturnType<typeof createMastodonMetrics>;
  start(): void;
  stop(reason: string): Promise<void>;
  healthProvider: ConnectorHealthProvider;
}

/**
 * Compose the full Mastodon streaming connector subsystem.
 *
 * Terminates at the existing ingestion boundary (processOpportunity) passed via
 * `process`.
 */
export function createMastodonRuntime(deps: MastodonBootstrapDeps): MastodonRuntime {
  const sourceId = deps.sourceId ?? MASTODON_SOURCE_ID;
  const metrics = createMastodonMetrics(deps.metricsRegistry);
  const checkpoint = new PostgresStreamingCheckpointStore(deps.pool, sourceId);

  const connectorDeps: MastodonConnectorDeps = {
    metrics,
    checkpoint,
    process: deps.process,
    logger: deps.logger,
    ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}),
    ...(deps.streamingBaseUrlOverrides ? { streamingBaseUrlOverrides: deps.streamingBaseUrlOverrides } : {}),
  };

  const connector = new MastodonConnector(
    {
      sourceId,
      instances: deps.config.instances,
      connectTimeoutMs: deps.config.connectTimeoutMs,
      idleTimeoutMs: deps.config.idleTimeoutMs,
      reconnectMinMs: deps.config.reconnectMinMs,
      reconnectMaxMs: deps.config.reconnectMaxMs,
      maxEventBytes: deps.config.maxEventBytes,
      includeReblogs: deps.config.includeReblogs,
    },
    connectorDeps,
  );

  const healthProvider: ConnectorHealthProvider = { health: () => connector.health() };

  let started = false;
  const start = (): void => {
    if (started) return;
    started = true;
    deps.logger.info(
      { sourceId, instanceCount: deps.config.instances.length },
      'mastodon connector starting',
    );
    connector.start().catch((err) => {
      deps.logger.error(
        { err: err instanceof Error ? err.message : String(err) },
        'mastodon connector start failed',
      );
    });
  };

  const stop = async (reason: string): Promise<void> => {
    started = false;
    await connector.stop(reason);
  };

  if (deps.autostart !== false) {
    start();
  }

  return { connector, metrics, start, stop, healthProvider };
}
