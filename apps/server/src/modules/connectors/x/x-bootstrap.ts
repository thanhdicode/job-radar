import type pg from 'pg';
import type { XConfig } from '@job-radar/config';
import type { ProcessDeps } from '@job-radar/core';
import type { Logger, Registry } from '@job-radar/observability';
import type { ConnectorHealthProvider } from '../../health/routes.js';
import { createXMetrics } from './x-metrics.js';
import { XRuleClient } from './x-rule-client.js';
import { XStreamClient } from './x-stream-client.js';
import { XUsageGuard } from './x-usage-guard.js';
import { XConnector } from './x-connector.js';

export const X_SOURCE_ID = '00000000-0000-0000-0000-000000000033';

export interface XBootstrapDeps {
  config: XConfig;
  pool: pg.Pool;
  process: ProcessDeps;
  metricsRegistry: Registry;
  logger: Logger;
  sourceId?: string;
  autostart?: boolean;
  fetchImpl?: typeof fetch;
  nowProvider?: () => Date;
}

export interface XRuntime {
  connector: XConnector;
  metrics: ReturnType<typeof createXMetrics>;
  start(): void;
  stop(reason: string): Promise<void>;
  healthProvider: ConnectorHealthProvider;
}

export function createXRuntime(deps: XBootstrapDeps): XRuntime {
  const sourceId = deps.sourceId ?? X_SOURCE_ID;
  const metrics = createXMetrics(deps.metricsRegistry);
  const fetchDeps = {
    ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}),
    logger: deps.logger,
  };
  const ruleClient = new XRuleClient(
    {
      apiBaseUrl: deps.config.apiBaseUrl,
      bearerToken: deps.config.bearerToken,
      requestTimeoutMs: deps.config.streamConnectTimeoutMs,
    },
    fetchDeps,
  );
  const streamClient = new XStreamClient(
    {
      apiBaseUrl: deps.config.apiBaseUrl,
      bearerToken: deps.config.bearerToken,
      connectTimeoutMs: deps.config.streamConnectTimeoutMs,
      idleTimeoutMs: deps.config.streamIdleTimeoutMs,
      reconnectMinMs: deps.config.reconnectMinMs,
      reconnectMaxMs: deps.config.reconnectMaxMs,
      maxEventBytes: deps.config.streamMaxEventBytes,
    },
    {
      ...fetchDeps,
      metrics,
    },
  );
  const usageGuard = new XUsageGuard(
    {
      enabled: deps.config.costGuardEnabled,
      sourceId,
      dailySoftLimit: deps.config.dailyPostReadSoftLimit,
      dailyHardLimit: deps.config.dailyPostReadHardLimit,
      monthlySoftLimit: deps.config.monthlyPostReadSoftLimit,
      monthlyHardLimit: deps.config.monthlyPostReadHardLimit,
    },
    deps.pool,
    metrics,
    deps.nowProvider,
  );
  const connector = new XConnector(
    {
      sourceId,
      ruleNamespace: deps.config.ruleNamespace,
      maxRuleLength: deps.config.maxRuleLength,
      includeReplies: deps.config.includeReplies,
      includeRetweets: deps.config.includeRetweets,
      languageMode: deps.config.languageMode,
      reconcileOnStart: deps.config.ruleReconcileOnStart,
    },
    {
      ruleClient,
      streamClient,
      usageGuard,
      process: deps.process,
      metrics,
      logger: deps.logger,
    },
  );
  const healthProvider: ConnectorHealthProvider = { health: () => connector.health() };
  let started = false;
  const start = (): void => {
    if (started) return;
    started = true;
    connector.start().catch((err) => {
      deps.logger.error({ err: err instanceof Error ? err.message : String(err) }, 'X connector start failed');
    });
  };
  const stop = async (reason: string): Promise<void> => {
    started = false;
    await connector.stop(reason);
  };
  if (deps.autostart !== false) start();
  return { connector, metrics, start, stop, healthProvider };
}
