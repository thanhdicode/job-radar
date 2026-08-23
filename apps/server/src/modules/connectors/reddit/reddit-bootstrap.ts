import type { Logger, Registry } from '@job-radar/observability';
import type { ProcessDeps } from '@job-radar/core';
import type { RedditSubredditSource } from './reddit-types.js';
import type { ConnectorHealthProvider } from '../../health/routes.js';
import { RedditClient } from './reddit-client.js';
import { RedditConnector } from './reddit-connector.js';
import { createRedditMetrics, type RedditMetrics } from './reddit-metrics.js';

export interface RedditConfig {
  enabled: boolean;
  clientId: string;
  clientSecret: string;
  userAgent: string;
  subreddits: RedditSubredditSource[];
  pollIntervalMs: number;
  requestTimeoutMs: number;
}

export interface RedditBootstrapDeps {
  config: RedditConfig;
  processDeps: ProcessDeps;
  metricsRegistry: Registry;
  logger: Logger;
  /** When false the runtime is created but not started (tests). */
  autostart?: boolean;
}

export interface RedditRuntime {
  connector: RedditConnector;
  client: RedditClient;
  metrics: RedditMetrics;
  start(): void;
  stop(): Promise<void>;
  healthProvider: ConnectorHealthProvider;
}

/**
 * Compose the full Reddit connector subsystem (official OAuth Data API).
 *
 * Terminates at the existing ingestion boundary (processOpportunity) passed
 * via `processDeps`. Feature-flagged OFF until the operator completes a dated
 * terms-of-use review (MASTER_PLAN Tier B policy).
 */
export function createRedditRuntime(deps: RedditBootstrapDeps): RedditRuntime {
  const metrics = createRedditMetrics(deps.metricsRegistry);
  const client = new RedditClient({
    logger: deps.logger,
    clientId: deps.config.clientId,
    clientSecret: deps.config.clientSecret,
    userAgent: deps.config.userAgent,
    timeoutMs: deps.config.requestTimeoutMs,
  });

  const connector = new RedditConnector({
    logger: deps.logger,
    processDeps: deps.processDeps,
    client,
    metrics,
    subreddits: deps.config.subreddits,
    pollIntervalMs: deps.config.pollIntervalMs,
  });

  const healthProvider: ConnectorHealthProvider = { health: () => connector.health() };

  let started = false;
  const start = (): void => {
    if (started) return;
    started = true;
    deps.logger.info(
      { subreddits: deps.config.subreddits.map((s) => s.name) },
      'reddit connector starting',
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
