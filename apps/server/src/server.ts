import { parseConfig } from '@job-radar/config';
import { createLogger, createMetricsRegistry, createHotPathMetrics } from '@job-radar/observability';
import { createPool, OpportunityRepository } from '@job-radar/database';
import { ExactDedupEngine, SystemClock } from '@job-radar/core';
import type { NotificationDispatcher } from '@job-radar/contracts';
import { buildApp, closeApp } from './app.js';
import { TelegramNotifier } from './modules/telegram/notifier.js';
import { FakeNotifier } from './modules/telegram/fake-notifier.js';
import type { AppContext, ConnectorHealthProvider } from './modules/health/routes.js';
import { createThreadsRuntime, type ThreadsRuntime } from './modules/connectors/threads/index.js';
import { createBlueskyRuntime, type BlueskyRuntime } from './modules/connectors/bluesky/index.js';
import { createMastodonRuntime, type MastodonRuntime } from './modules/connectors/mastodon/index.js';
import { createXRuntime, type XRuntime } from './modules/connectors/x/index.js';
import { createTelegramSourceRuntime, type TelegramSourceRuntime } from './modules/connectors/telegram-source/index.js';
import { createDiscordRuntime, type DiscordRuntime } from './modules/connectors/discord/index.js';
import { createFbBrowserMetrics, FbBrowserConnector } from './modules/connectors/facebook-browser/index.js';
import { AndroidBridgeRepository, BridgeService } from './modules/bridge/index.js';
import type { BridgeRouteContext } from './modules/bridge/bridge-routes.js';
import type { DashboardApiContext } from './modules/dashboard/dashboard-api.js';
import { hashPassword } from './modules/dashboard/dashboard-api.js';
import { EnrichmentService, ensureEnrichmentTable, createProvider, CostGuard } from './modules/enrichment/index.js';

const DEFAULT_WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';

async function main(): Promise<void> {
  const config = parseConfig(process.env);
  const logger = createLogger({ level: config.env.LOG_LEVEL, isProduction: config.isProduction });

  const pool = createPool({
    connectionString: config.env.DATABASE_URL,
    min: config.env.DATABASE_POOL_MIN,
    max: config.env.DATABASE_POOL_MAX,
  });

  const repo = new OpportunityRepository(pool);
  const dedup = new ExactDedupEngine();
  const clock = new SystemClock();
  const metricsRegistry = createMetricsRegistry();
  const metrics = createHotPathMetrics(metricsRegistry);

  let notifier: NotificationDispatcher;
  if (config.telegram.enabled && config.telegram.alertChatId) {
    notifier = new TelegramNotifier({
      botToken: config.telegram.botToken,
      alertChatId: config.telegram.alertChatId,
      logger,
    });
    logger.info('telegram notifier: real bot configured');
  } else {
    notifier = new FakeNotifier();
    logger.info('telegram notifier: fake (no bot token or chat id configured)');
  }

  const processDeps = {
    repo,
    dedup,
    notifier,
    clock,
    metrics,
    workspaceId: DEFAULT_WORKSPACE_ID,
    alertMaxAgeSeconds: config.telegram.alertMaxAgeSeconds,
  };

  // Threads connector — only constructed when enabled. When disabled, the
  // server starts normally with no Threads credentials required.
  let threadsRuntime: ThreadsRuntime | null = null;
  let xRuntime: XRuntime | null = null;
  let blueskyRuntime: BlueskyRuntime | null = null;
  let mastodonRuntime: MastodonRuntime | null = null;
  let telegramSourceRuntime: TelegramSourceRuntime | null = null;
  let discordRuntime: DiscordRuntime | null = null;
  const connectors = new Map<string, ConnectorHealthProvider>();

  if (config.threads.enabled) {
    threadsRuntime = createThreadsRuntime({
      config: config.threads,
      pool,
      process: processDeps,
      metricsRegistry,
      logger,
    });
    connectors.set('threads', threadsRuntime.healthProvider);
    logger.info('threads connector: enabled');
  } else {
    logger.info('threads connector: disabled (THREADS_ENABLED=false)');
  }

  if (config.x.enabled) {
    xRuntime = createXRuntime({
      config: config.x,
      pool,
      process: processDeps,
      metricsRegistry,
      logger,
    });
    connectors.set('x', xRuntime.healthProvider);
    logger.info('X connector: enabled');
  } else {
    logger.info('X connector: disabled (X_ENABLED=false)');
  }

  if (config.bluesky.enabled) {
    blueskyRuntime = createBlueskyRuntime({
      config: config.bluesky,
      pool,
      process: processDeps,
      metricsRegistry,
      logger,
    });
    connectors.set('bluesky', blueskyRuntime.healthProvider);
    logger.info('bluesky connector: enabled');
  } else {
    logger.info('bluesky connector: disabled (BLUESKY_ENABLED=false)');
  }

  if (config.mastodon.enabled) {
    mastodonRuntime = createMastodonRuntime({
      config: config.mastodon,
      pool,
      process: processDeps,
      metricsRegistry,
      logger,
    });
    connectors.set('mastodon', mastodonRuntime.healthProvider);
    logger.info('mastodon connector: enabled');
  } else {
    logger.info('mastodon connector: disabled (MASTODON_ENABLED=false)');
  }

  if (config.telegramSource.enabled) {
    telegramSourceRuntime = createTelegramSourceRuntime({
      config: config.telegramSource,
      process: processDeps,
      metricsRegistry,
      logger,
    });
    connectors.set('telegram-source', telegramSourceRuntime.healthProvider);
    logger.info('telegram source connector: enabled');
  } else {
    logger.info('telegram source connector: disabled (TELEGRAM_SOURCE_ENABLED=false)');
  }

  if (config.discord.enabled) {
    discordRuntime = createDiscordRuntime({
      config: config.discord,
      process: processDeps,
      metricsRegistry,
      logger,
    });
    connectors.set('discord', discordRuntime.healthProvider);
    logger.info('discord connector: enabled');
  } else {
    logger.info('discord connector: disabled (DISCORD_ENABLED=false)');
  }

  // Facebook browser crawler connector — webhook receiver for Python crawler.
  let fbBrowserConnector: FbBrowserConnector | null = null;
  if (config.fbBrowser.enabled) {
    const fbBrowserMetrics = createFbBrowserMetrics(metricsRegistry);
    fbBrowserConnector = new FbBrowserConnector(
      {
        sourceId: '00000000-0000-0000-0000-000000000030',
        crawlerBaseUrl: config.fbBrowser.crawlerBaseUrl,
        crawlIntervalMs: config.fbBrowser.crawlIntervalMs,
        enabled: true,
      },
      {
        metrics: fbBrowserMetrics,
        process: processDeps,
        logger,
      },
    );
    connectors.set('facebook_browser', fbBrowserConnector);
    logger.info('fb browser connector: enabled');
  } else {
    logger.info('fb browser connector: disabled (FB_BROWSER_ENABLED=false)');
  }

  // Android companion bridge — Facebook notification ingestion.
  let bridgeRouteContext: BridgeRouteContext | null = null;
  if (config.androidBridge.enabled) {
    const bridgeRepo = new AndroidBridgeRepository(pool);
    const bridgeService = new BridgeService({
      repo: bridgeRepo,
      logger,
      config: config.androidBridge,
      workspaceId: DEFAULT_WORKSPACE_ID,
      processDeps,
    });
    bridgeRouteContext = { service: bridgeService, config: config.androidBridge };
    logger.info('android bridge: enabled');
  } else {
    logger.info('android bridge: disabled (ANDROID_BRIDGE_ENABLED=false)');
  }

  // Dashboard control plane API — never required for ingestion.
  let dashboardApiContext: DashboardApiContext | null = null;
  if (config.env.ADMIN_EMAIL && config.env.ADMIN_PASSWORD_BOOTSTRAP) {
    const adminPasswordHash = await hashPassword(config.env.ADMIN_PASSWORD_BOOTSTRAP);
    dashboardApiContext = {
      pool,
      workspaceId: DEFAULT_WORKSPACE_ID,
      logger,
      sessionSecret: config.env.SESSION_SECRET,
      adminEmail: config.env.ADMIN_EMAIL,
      adminPasswordHash,
    };
    logger.info('dashboard api: enabled');
  } else {
    logger.info('dashboard api: disabled (ADMIN_EMAIL/ADMIN_PASSWORD_BOOTSTRAP not set)');
  }

  // AI enrichment — async, never blocks first alert.
  // The enrichment service is constructed here and will be triggered
  // asynchronously after the hot path completes (post-alert).
  // It is intentionally NOT wired into processOpportunity to ensure
  // the first alert is never delayed by LLM calls.
  let enrichmentService: EnrichmentService | null = null;
  if (config.enrichment.enabled) {
    await ensureEnrichmentTable(pool);
    const provider = createProvider({
      provider: config.enrichment.provider,
      apiKey: config.enrichment.apiKey,
      model: config.enrichment.model,
      timeoutMs: config.enrichment.timeoutMs,
    });
    const costGuard = new CostGuard(
      {
        dailyCostCapUsd: config.enrichment.dailyCostLimitUsd,
        monthlyCostCapUsd: config.enrichment.monthlyCostLimitUsd,
        maxRequestsPerDay: config.enrichment.maxRequestsPerDay,
      },
      logger,
    );
    enrichmentService = new EnrichmentService({
      pool,
      logger,
      provider,
      costGuard,
      notifier,
      workspaceId: DEFAULT_WORKSPACE_ID,
      enabled: true,
      minBand: config.enrichment.minBand,
    });
    logger.info({ provider: config.enrichment.provider, minBand: config.enrichment.minBand }, 'enrichment: enabled');
  } else {
    logger.info('enrichment: disabled (ENRICHMENT_ENABLED=false)');
  }

  const ctx: AppContext = {
    repo,
    notifier,
    dedup,
    clock,
    logger,
    metrics,
    metricsRegistry,
    workspaceId: DEFAULT_WORKSPACE_ID,
    alertMaxAgeSeconds: config.telegram.alertMaxAgeSeconds,
    connectors,
    ...(config.telegram.ownerUserId ? { telegramOwnerUserId: config.telegram.ownerUserId } : {}),
    ...(config.telegram.webhookSecret ? { telegramWebhookSecret: config.telegram.webhookSecret } : {}),
    ...(config.telegram.webhookPathSecret
      ? { telegramWebhookPathSecret: config.telegram.webhookPathSecret }
      : {}),
    ...(telegramSourceRuntime
      ? {
          telegramSourceConnector: telegramSourceRuntime.connector,
          telegramSourceWebhookSecret: config.telegramSource.webhookSecret,
          ...(config.telegramSource.webhookPathSecret
            ? { telegramSourceWebhookPathSecret: config.telegramSource.webhookPathSecret }
            : {}),
        }
      : {}),
    ...(bridgeRouteContext ? { bridgeRouteContext } : {}),
    ...(dashboardApiContext ? { dashboardApiContext } : {}),
    ...(enrichmentService ? { enrichmentService } : {}),
    ...(fbBrowserConnector ? { fbBrowserConnector } : {}),
  };

  const app = await buildApp(ctx);
  const port = Number.parseInt(process.env['PORT'] ?? '3000', 10);
  const host = process.env['HOST'] ?? '0.0.0.0';

  await app.listen({ port, host });
  logger.info({ port, host, threadsEnabled: config.threads.enabled }, 'job-radar server listening');

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'shutting down');
    if (threadsRuntime) {
      await threadsRuntime.stop(signal).catch((err) => {
        logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'threads connector shutdown error');
      });
    }
    if (xRuntime) {
      await xRuntime.stop(signal).catch((err) => {
        logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'X connector shutdown error');
      });
    }
    if (blueskyRuntime) {
      await blueskyRuntime.stop(signal).catch((err) => {
        logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'bluesky connector shutdown error');
      });
    }
    if (mastodonRuntime) {
      await mastodonRuntime.stop(signal).catch((err) => {
        logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'mastodon connector shutdown error');
      });
    }
    if (telegramSourceRuntime) {
      await telegramSourceRuntime.stop(signal).catch((err) => {
        logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'telegram source connector shutdown error');
      });
    }
    if (discordRuntime) {
      await discordRuntime.stop(signal).catch((err) => {
        logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'discord connector shutdown error');
      });
    }
    await closeApp(app);
    await pool.end();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

void main().catch((err) => {
  console.error('fatal startup error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
