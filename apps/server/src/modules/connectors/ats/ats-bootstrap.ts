import type { Logger, Registry } from '@job-radar/observability';
import type { ProcessDeps } from '@job-radar/core';
import type { AtsCompany } from './ats-types.js';
import type { ConnectorHealthProvider } from '../../health/routes.js';
import { AtsClient } from './ats-client.js';
import { AtsConnector } from './ats-connector.js';
import { createAtsMetrics, type AtsMetrics } from './ats-metrics.js';

export const ATS_SOURCE_ID = 'ats';

export interface AtsConfig {
  enabled: boolean;
  companies: AtsCompany[];
  pollIntervalMs: number;
  requestTimeoutMs: number;
}

export interface AtsBootstrapDeps {
  config: AtsConfig;
  processDeps: ProcessDeps;
  metricsRegistry: Registry;
  logger: Logger;
  /** When false the runtime is created but not started (tests). */
  autostart?: boolean;
}

export interface AtsRuntime {
  connector: AtsConnector;
  client: AtsClient;
  metrics: AtsMetrics;
  start(): void;
  stop(): Promise<void>;
  healthProvider: ConnectorHealthProvider;
}

/**
 * Compose the full ATS connector subsystem.
 *
 * Terminates at the existing ingestion boundary (processOpportunity) passed via
 * `processDeps`. Polls configured Greenhouse, Lever, and Ashby boards at the
 * configured interval.
 */
export function createAtsRuntime(deps: AtsBootstrapDeps): AtsRuntime {
  const metrics = createAtsMetrics(deps.metricsRegistry);
  const client = new AtsClient({
    logger: deps.logger,
    timeoutMs: deps.config.requestTimeoutMs,
  });

  const connector = new AtsConnector({
    logger: deps.logger,
    processDeps: deps.processDeps,
    client,
    metrics,
    companies: deps.config.companies,
    pollIntervalMs: deps.config.pollIntervalMs,
  });

  const healthProvider: ConnectorHealthProvider = { health: () => connector.health() };

  let started = false;
  const start = (): void => {
    if (started) return;
    started = true;
    deps.logger.info(
      { companyCount: deps.config.companies.length, atsTypes: deps.config.companies.map((c: AtsCompany) => c.ats) },
      'ats connector starting',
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
