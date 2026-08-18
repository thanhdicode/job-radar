import type pg from 'pg';
import type { Logger, Registry } from '@job-radar/observability';
import type { ProcessDeps } from '@job-radar/core';
import type { ThreadsConfig } from '@job-radar/config';
import { createThreadsMetrics, type ThreadsMetrics } from './threads-metrics.js';
import { ThreadsClient } from './threads-client.js';
import { ThreadsCheckpointStore } from './threads-checkpoint.js';
import { ThreadsConnector } from './threads-connector.js';
import { ThreadsScheduler, type ThreadsRunner } from './threads-scheduler.js';
import { THREADS_QUERY_SET, type ThreadsQuery } from './threads-query-set.js';
import type { ConnectorHealthProvider } from '../../health/routes.js';

export const THREADS_SOURCE_ID = '00000000-0000-0000-0000-000000000030';

export interface ThreadsBootstrapDeps {
  config: ThreadsConfig;
  pool: pg.Pool;
  process: ProcessDeps;
  metricsRegistry: Registry;
  logger: Logger;
  sourceId?: string;
  queries?: readonly ThreadsQuery[];
  fetchImpl?: typeof fetch;
  nowProvider?: () => Date;
  /** When false the runtime is created but never started (tests). */
  autostart?: boolean;
}

export interface ThreadsRuntime {
  connector: ThreadsConnector;
  scheduler: ThreadsScheduler;
  metrics: ThreadsMetrics;
  runner: ThreadsRunner;
  start(): void;
  stop(reason: string): Promise<void>;
  healthProvider: ConnectorHealthProvider;
}

/**
 * Compose the full Threads connector subsystem: client, metrics, checkpoint,
 * connector orchestrator, and query scheduler. Terminates at the existing
 * ingestion boundary (processOpportunity) passed via `process`.
 */
export function createThreadsRuntime(deps: ThreadsBootstrapDeps): ThreadsRuntime {
  const sourceId = deps.sourceId ?? THREADS_SOURCE_ID;
  const queries = deps.queries ?? THREADS_QUERY_SET;

  const metrics = createThreadsMetrics(deps.metricsRegistry);

  const client = new ThreadsClient(
    {
      apiBaseUrl: deps.config.apiBaseUrl,
      apiVersion: deps.config.apiVersion,
      accessToken: deps.config.accessToken,
      requestTimeoutMs: deps.config.requestTimeoutMs,
      maxRetries: deps.config.maxRetries,
    },
    {
      ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}),
      logger: deps.logger,
    },
  );

  const checkpoint = new ThreadsCheckpointStore(deps.pool, sourceId);

  const connector = new ThreadsConnector(
    {
      sourceId,
      searchLimit: deps.config.searchLimit,
      queryLookbackSeconds: deps.config.queryLookbackSeconds,
      ...(deps.nowProvider ? { nowProvider: deps.nowProvider } : {}),
    },
    {
      client,
      metrics,
      checkpoint,
      process: deps.process,
      logger: deps.logger,
    },
  );

  const scheduler = new ThreadsScheduler(
    {
      searchIntervalMs: deps.config.searchIntervalMs,
      maxConcurrentQueries: deps.config.maxConcurrentQueries,
    },
    { connector, queries, logger: deps.logger },
  );

  const healthProvider: ConnectorHealthProvider = { health: () => connector.health() };

  let started = false;

  const start = (): void => {
    if (started) return;
    started = true;
    // Load persisted checkpoints so restarts do not lose progress.
    checkpoint.load().catch((err) => {
      deps.logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'threads checkpoint load failed; starting from empty watermark',
      );
    });
    connector.setState('STARTING');
    scheduler.start();
    deps.logger.info(
      { sourceId, queryCount: queries.length, intervalMs: deps.config.searchIntervalMs },
      'threads connector started',
    );
  };

  const stop = async (reason: string): Promise<void> => {
    await scheduler.stop(reason);
    connector.setState('STOPPED');
  };

  if (deps.autostart !== false) {
    start();
  }

  return { connector, scheduler, metrics, runner: connector, start, stop, healthProvider };
}
