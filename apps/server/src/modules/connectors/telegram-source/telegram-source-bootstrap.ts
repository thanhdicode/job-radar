import type { Registry } from '@job-radar/observability';
import type { Logger } from '@job-radar/observability';
import type { ProcessDeps } from '@job-radar/core';
import type { TelegramSourceConfig } from '@job-radar/config';
import type { ConnectorHealthProvider } from '../../health/routes.js';
import { createTelegramSourceMetrics } from './telegram-source-metrics.js';
import { TelegramSourceConnector } from './telegram-source-connector.js';

export const TELEGRAM_SOURCE_ID = '00000000-0000-0000-0000-000000000034';

export interface TelegramSourceBootstrapDeps {
  config: TelegramSourceConfig;
  process: ProcessDeps;
  metricsRegistry: Registry;
  logger: Logger;
  sourceId?: string;
  autostart?: boolean;
}

export interface TelegramSourceRuntime {
  connector: TelegramSourceConnector;
  metrics: ReturnType<typeof createTelegramSourceMetrics>;
  start(): void;
  stop(reason: string): Promise<void>;
  healthProvider: ConnectorHealthProvider;
}

/**
 * Compose the Telegram community source connector.
 *
 * The connector is webhook-driven: it does not open outbound connections on
 * its own. Webhook registration with the Telegram Bot API (setWebhook) is an
 * operational step performed out-of-band (or via a future admin command); the
 * connector only processes updates that arrive at the registered webhook.
 */
export function createTelegramSourceRuntime(
  deps: TelegramSourceBootstrapDeps,
): TelegramSourceRuntime {
  const sourceId = deps.sourceId ?? TELEGRAM_SOURCE_ID;
  const metrics = createTelegramSourceMetrics(deps.metricsRegistry);
  const connector = new TelegramSourceConnector(
    { sourceId, config: deps.config },
    { metrics, process: deps.process, logger: deps.logger },
  );

  const healthProvider: ConnectorHealthProvider = { health: () => connector.health() };

  let started = false;
  const start = (): void => {
    if (started) return;
    started = true;
    connector.start().catch((err) => {
      deps.logger.error(
        { err: err instanceof Error ? err.message : String(err) },
        'telegram source connector start failed',
      );
    });
  };
  const stop = async (reason: string): Promise<void> => {
    started = false;
    await connector.stop(reason);
  };

  if (deps.autostart !== false) start();

  return { connector, metrics, start, stop, healthProvider };
}
