import type pg from 'pg';
import type { Logger, Registry } from '@job-radar/observability';
import type { BlueskyConfig } from '@job-radar/config';
import type { ProcessDeps } from '@job-radar/core';
import type { ConnectorHealthProvider } from '../../health/routes.js';
import { createBlueskyMetrics } from './bluesky-metrics.js';
import { JetstreamClient } from './bluesky-jetstream-client.js';
import { BlueskyConnector } from './bluesky-connector.js';
import { PostgresStreamingCheckpointStore, MutableCursorProvider } from '../shared/checkpoint-store.js';

export const BLUESKY_SOURCE_ID = '00000000-0000-0000-0000-000000000031';

export interface BlueskyBootstrapDeps {
  config: BlueskyConfig;
  pool: pg.Pool;
  process: ProcessDeps;
  metricsRegistry: Registry;
  logger: Logger;
  sourceId?: string;
  /** When false the runtime is created but not started (tests). */
  autostart?: boolean;
  /** Override WebSocket constructor (tests). */
  webSocketImpl?: typeof WebSocket | undefined;
}

export interface BlueskyRuntime {
  connector: BlueskyConnector;
  client: JetstreamClient;
  metrics: ReturnType<typeof createBlueskyMetrics>;
  start(): void;
  stop(reason: string): Promise<void>;
  healthProvider: ConnectorHealthProvider;
}

/**
 * Compose the full Bluesky Jetstream connector subsystem.
 *
 * Terminates at the existing ingestion boundary (processOpportunity) passed via
 * `process`.
 */
export function createBlueskyRuntime(deps: BlueskyBootstrapDeps): BlueskyRuntime {
  const sourceId = deps.sourceId ?? BLUESKY_SOURCE_ID;
  const metrics = createBlueskyMetrics(deps.metricsRegistry);
  const checkpoint = new PostgresStreamingCheckpointStore(deps.pool, sourceId);
  const cursor = new MutableCursorProvider();

  const client = new JetstreamClient(
    {
      urls: deps.config.jetstreamUrls,
      maxEventBytes: deps.config.maxEventBytes,
      connectTimeoutMs: deps.config.connectTimeoutMs,
      idleTimeoutMs: deps.config.idleTimeoutMs,
      reconnectMinMs: deps.config.reconnectMinMs,
      reconnectMaxMs: deps.config.reconnectMaxMs,
      cursorOverlapUs: deps.config.cursorOverlapUs,
    },
    {
      metrics,
      logger: deps.logger,
      cursor,
      ...(deps.webSocketImpl ? { webSocketImpl: deps.webSocketImpl } : {}),
    },
  );

  const connector = new BlueskyConnector(
    { sourceId },
    {
      client,
      metrics,
      checkpoint,
      cursor,
      process: deps.process,
      logger: deps.logger,
    },
  );

  const healthProvider: ConnectorHealthProvider = { health: () => connector.health() };

  let started = false;
  const start = (): void => {
    if (started) return;
    started = true;
    deps.logger.info(
      { sourceId, endpoints: deps.config.jetstreamUrls },
      'bluesky connector starting',
    );
    connector.start().catch((err) => {
      deps.logger.error(
        { err: err instanceof Error ? err.message : String(err) },
        'bluesky connector start failed',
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

  return { connector, client, metrics, start, stop, healthProvider };
}
