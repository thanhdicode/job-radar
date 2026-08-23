import type { Logger, Registry } from '@job-radar/observability';
import type { ProcessDeps } from '@job-radar/core';
import type { JobBoardSource } from './jobboards-types.js';
import type { ConnectorHealthProvider } from '../../health/routes.js';
import { JobBoardsClient } from './jobboards-client.js';
import { JobBoardsConnector } from './jobboards-connector.js';
import { createJobBoardsMetrics, type JobBoardsMetrics } from './jobboards-metrics.js';

export const JOBBOARDS_SOURCE_ID = 'jobboard';

export interface JobBoardsConfig {
  enabled: boolean;
  sources: JobBoardSource[];
  pollIntervalMs: number;
  requestTimeoutMs: number;
}

export interface JobBoardsBootstrapDeps {
  config: JobBoardsConfig;
  processDeps: ProcessDeps;
  metricsRegistry: Registry;
  logger: Logger;
  /** When false the runtime is created but not started (tests). */
  autostart?: boolean;
}

export interface JobBoardsRuntime {
  connector: JobBoardsConnector;
  client: JobBoardsClient;
  metrics: JobBoardsMetrics;
  start(): void;
  stop(): Promise<void>;
  healthProvider: ConnectorHealthProvider;
}

/**
 * Compose the full job board connector subsystem.
 *
 * Terminates at the existing ingestion boundary (processOpportunity) passed
 * via `processDeps`. Polls configured public job board APIs (Remotive,
 * RemoteOK, HackerNews) at the configured interval.
 */
export function createJobBoardsRuntime(deps: JobBoardsBootstrapDeps): JobBoardsRuntime {
  const metrics = createJobBoardsMetrics(deps.metricsRegistry);
  const client = new JobBoardsClient({
    logger: deps.logger,
    timeoutMs: deps.config.requestTimeoutMs,
  });

  const connector = new JobBoardsConnector({
    logger: deps.logger,
    processDeps: deps.processDeps,
    client,
    metrics,
    sources: deps.config.sources,
    pollIntervalMs: deps.config.pollIntervalMs,
  });

  const healthProvider: ConnectorHealthProvider = { health: () => connector.health() };

  let started = false;
  const start = (): void => {
    if (started) return;
    started = true;
    deps.logger.info(
      { providers: deps.config.sources.map((s) => s.provider) },
      'jobboards connector starting',
    );
    void connector.start();
  };

  const stop = async (): Promise<void> => {
    started = false;
    await connector.stop();
  };

  if (deps.autostart !== false) {
    start();
  }

  return { connector, client, metrics, start, stop, healthProvider };
}
