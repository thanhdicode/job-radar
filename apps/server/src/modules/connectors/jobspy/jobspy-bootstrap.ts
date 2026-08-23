import type { Logger, Registry } from '@job-radar/observability';
import type { ProcessDeps } from '@job-radar/core';
import type { ConnectorHealthProvider } from '../../health/routes.js';
import { JobSpyClient, type JobSpySearchSpec } from './jobspy-client.js';
import { JobSpyConnector } from './jobspy-connector.js';
import { createJobSpyMetrics, type JobSpyMetrics } from './jobspy-metrics.js';

export interface JobSpyConfig {
  enabled: boolean;
  serviceUrl: string;
  searches: JobSpySearchSpec[];
  pollIntervalMs: number;
  requestTimeoutMs: number;
}

export interface JobSpyBootstrapDeps {
  config: JobSpyConfig;
  processDeps: ProcessDeps;
  metricsRegistry: Registry;
  logger: Logger;
  /** When false the runtime is created but not started (tests). */
  autostart?: boolean;
}

export interface JobSpyRuntime {
  connector: JobSpyConnector;
  client: JobSpyClient;
  metrics: JobSpyMetrics;
  start(): void;
  stop(): Promise<void>;
  healthProvider: ConnectorHealthProvider;
}

/**
 * Compose the full JobSpy subsystem (Node puller + Python sidecar).
 *
 * Terminates at the existing ingestion boundary (processOpportunity) passed
 * via `processDeps`. OFF by default — operator accepts platform ToS risk.
 */
export function createJobSpyRuntime(deps: JobSpyBootstrapDeps): JobSpyRuntime {
  const metrics = createJobSpyMetrics(deps.metricsRegistry);
  const client = new JobSpyClient({
    logger: deps.logger,
    serviceUrl: deps.config.serviceUrl,
    timeoutMs: deps.config.requestTimeoutMs,
  });

  const connector = new JobSpyConnector({
    logger: deps.logger,
    processDeps: deps.processDeps,
    client,
    metrics,
    searches: deps.config.searches,
    pollIntervalMs: deps.config.pollIntervalMs,
  });

  const healthProvider: ConnectorHealthProvider = { health: () => connector.health() };

  let started = false;
  const start = (): void => {
    if (started) return;
    started = true;
    deps.logger.info(
      { terms: deps.config.searches.map((s) => s.term), serviceUrl: deps.config.serviceUrl },
      'jobspy connector starting',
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
