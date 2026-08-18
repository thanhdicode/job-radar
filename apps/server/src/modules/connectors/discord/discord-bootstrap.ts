import type { Registry, Logger } from '@job-radar/observability';
import type { ProcessDeps } from '@job-radar/core';
import type { DiscordConfig } from '@job-radar/config';
import type { ConnectorHealthProvider } from '../../health/routes.js';
import { createDiscordMetrics } from './discord-metrics.js';
import { DiscordConnector } from './discord-connector.js';
import { NodeWebSocketTransport, type DiscordGatewayTransport } from './discord-transport.js';

export const DISCORD_SOURCE_ID = '00000000-0000-0000-0000-000000000035';

export const DISCORD_GATEWAY_URL = 'wss://gateway.discord.gg/?v=10&encoding=json';

export interface DiscordBootstrapDeps {
  config: DiscordConfig;
  process: ProcessDeps;
  metricsRegistry: Registry;
  logger: Logger;
  sourceId?: string;
  gatewayUrl?: string;
  transport?: DiscordGatewayTransport;
  autostart?: boolean;
}

export interface DiscordRuntime {
  connector: DiscordConnector;
  metrics: ReturnType<typeof createDiscordMetrics>;
  start(): void;
  stop(reason: string): Promise<void>;
  healthProvider: ConnectorHealthProvider;
}

/**
 * Compose the Discord community source connector.
 *
 * The connector opens a long-lived Gateway WebSocket using the official
 * Discord Gateway protocol. It does NOT use a user token or self-bot
 * behavior — only a bot token with configured intents.
 */
export function createDiscordRuntime(deps: DiscordBootstrapDeps): DiscordRuntime {
  const sourceId = deps.sourceId ?? DISCORD_SOURCE_ID;
  const gatewayUrl = deps.gatewayUrl ?? DISCORD_GATEWAY_URL;
  const metrics = createDiscordMetrics(deps.metricsRegistry);
  const transport = deps.transport ?? new NodeWebSocketTransport(deps.logger);
  const connector = new DiscordConnector(
    { sourceId, config: deps.config, gatewayUrl },
    { metrics, process: deps.process, logger: deps.logger, transport },
  );

  const healthProvider: ConnectorHealthProvider = { health: () => connector.health() };

  let started = false;
  const start = (): void => {
    if (started) return;
    started = true;
    connector.start().catch((err) => {
      deps.logger.error(
        { err: err instanceof Error ? err.message : String(err) },
        'discord connector start failed',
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
