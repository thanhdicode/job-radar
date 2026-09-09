import { parseConfig, loadLocalEnv } from '@openjob/config';
import { createLogger, createMetricsRegistry, createHotPathMetrics } from '@openjob/observability';
import { createPool, OpportunityRepository } from '@openjob/database';
import { ExactDedupEngine, NearDedupEngine, SystemClock } from '@openjob/core';
import type { NotificationDispatcher } from '@openjob/contracts';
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
import { startEnrichmentRuntime, type EnrichmentRuntime } from './modules/enrichment/enrichment-worker.js';
import { FeedbackService } from './modules/feedback/feedback-service.js';
import { PostgresFeedbackStore } from './modules/feedback/postgres-feedback-store.js';
import { createAtsRuntime, type AtsRuntime } from './modules/connectors/ats/index.js';
import { createJobBoardsRuntime, type JobBoardsRuntime } from './modules/connectors/jobboards/index.js';
import { createRedditRuntime, type RedditRuntime } from './modules/connectors/reddit/index.js';
import { createJobSpyRuntime, type JobSpyRuntime } from './modules/connectors/jobspy/index.js';

const DEFAULT_WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';

// Load nearest .env before config validation (Node built-in loader; existing
// process.env keeps precedence). Safe no-op in containers with real env.
loadLocalEnv();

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
  const nearDedup = new NearDedupEngine();
  const clock = new SystemClock();
  const metricsRegistry = createMetricsRegistry();
  const metrics = createHotPathMetrics(metricsRegistry);

  // Feedback loop: weights refresh from Postgres-backed feedback every 5 min
  // and flow into fastScore via processDeps.weightOverrides.
  const weightHolder: { weights?: Record<string, number> } = {};
  const feedbackService = new FeedbackService({
    store: new PostgresFeedbackStore(pool),
    logger,
    metricsRegistry,
  });
  const refreshWeights = (): void => {
    void feedbackService
      .getAdjustedWeights()
      .then((weights) => {
        weightHolder.weights = weights;
      })
      .catch((err: unknown) => {
        logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'feedback weight refresh failed');
      });
  };
  refreshWeights();
  const weightsRefreshTimer = setInterval(refreshWeights, 5 * 60_000);
  weightsRefreshTimer.unref();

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
    nearDedup,
    notifier,
    clock,
    metrics,
    workspaceId: DEFAULT_WORKSPACE_ID,
    alertMaxAgeSeconds: config.telegram.alertMaxAgeSeconds,
    dedupMergeWindowSeconds: config.env.DEDUP_MERGE_WINDOW_DAYS * 24 * 3600,
    weightOverrides: (): Record<string, number> | undefined => weightHolder.weights,
  };

  let threadsRuntime: ThreadsRuntime | null = null;
  let xRuntime: XRuntime | null = null;
  let blueskyRuntime: BlueskyRuntime | null = null;
  let mastodonRuntime: MastodonRuntime | null = null;
  let telegramSourceRuntime: TelegramSourceRuntime | null = null;
  let discordRuntime: DiscordRuntime | null = null;
  let atsRuntime: AtsRuntime | null = null;
  let jobboardsRuntime: JobBoardsRuntime | null = null;
  let redditRuntime: RedditRuntime | null = null;
  let jobspyRuntime: JobSpyRuntime | null = null;
  const connectors = new Map<string, ConnectorHealthProvider>();

  if (config.threads.enabled) {
    threadsRuntime = createThreadsRuntime({ config: config.threads, pool, process: processDeps, metricsRegistry, logger });
    connectors.set('threads', threadsRuntime.healthProvider);
    logger.info('threads connector: enabled');
  }

  if (config.x.enabled) {
    xRuntime = createXRuntime({ config: config.x, pool, process: processDeps, metricsRegistry, logger });
    connectors.set('x', xRuntime.healthProvider);
    logger.info('X connector: enabled');
  }

  if (config.bluesky.enabled) {
    blueskyRuntime = createBlueskyRuntime({ config: config.bluesky, pool, process: processDeps, metricsRegistry, logger });
    connectors.set('bluesky', blueskyRuntime.healthProvider);
    logger.info('bluesky connector: enabled');
  }

  if (config.mastodon.enabled) {
    mastodonRuntime = createMastodonRuntime({ config: config.mastodon, pool, process: processDeps, metricsRegistry, logger });
    connectors.set('mastodon', mastodonRuntime.healthProvider);
    logger.info('mastodon connector: enabled');
  }

  if (config.telegramSource.enabled) {
    telegramSourceRuntime = createTelegramSourceRuntime({ config: config.telegramSource, process: processDeps, metricsRegistry, logger });
    connectors.set('telegram-source', telegramSourceRuntime.healthProvider);
    logger.info('telegram source connector: enabled');
  }

  if (config.discord.enabled) {
    discordRuntime = createDiscordRuntime({ config: config.discord, process: processDeps, metricsRegistry, logger });
    connectors.set('discord', discordRuntime.healthProvider);
    logger.info('discord connector: enabled');
  }

  let fbBrowserConnector: FbBrowserConnector | null = null;
  if (config.fbBrowser.enabled) {
    const fbBrowserMetrics = createFbBrowserMetrics(metricsRegistry);
    fbBrowserConnector = new FbBrowserConnector(
      { sourceId: '00000000-0000-0000-0000-000000000030', crawlerBaseUrl: config.fbBrowser.crawlerBaseUrl, crawlIntervalMs: config.fbBrowser.crawlIntervalMs, enabled: true },
      { metrics: fbBrowserMetrics, process: processDeps, logger },
    );
    connectors.set('facebook_browser', fbBrowserConnector);
    logger.info('fb browser connector: enabled');
  }

  if (config.ats.enabled) {
    atsRuntime = createAtsRuntime({ config: config.ats, processDeps, metricsRegistry, logger });
    connectors.set('ats', atsRuntime.healthProvider);
    logger.info('ats connector: enabled');
  }

  if (config.jobboards.enabled) {
    jobboardsRuntime = createJobBoardsRuntime({ config: config.jobboards, processDeps, metricsRegistry, logger });
    connectors.set('jobboard', jobboardsRuntime.healthProvider);
    logger.info('jobboards connector: enabled');
  }

  if (config.reddit.enabled) {
    redditRuntime = createRedditRuntime({ config: config.reddit, processDeps, metricsRegistry, logger });
    connectors.set('reddit', redditRuntime.healthProvider);
    logger.info('reddit connector: enabled');
  }

  if (config.jobspy.enabled) {
    jobspyRuntime = createJobSpyRuntime({ config: config.jobspy, processDeps, metricsRegistry, logger });
    connectors.set('jobspy', jobspyRuntime.healthProvider);
    logger.warn('jobspy connector: enabled — scraping boards without public APIs; personal use only');
  }

  let bridgeRouteContext: BridgeRouteContext | null = null;
  if (config.androidBridge.enabled) {
    const bridgeRepo = new AndroidBridgeRepository(pool);
    const bridgeService = new BridgeService({ repo: bridgeRepo, logger, config: config.androidBridge, workspaceId: DEFAULT_WORKSPACE_ID, processDeps });
    bridgeRouteContext = { service: bridgeService, config: config.androidBridge };
    logger.info('android bridge: enabled');
  }

  let dashboardApiContext: DashboardApiContext | null = null;
  if (config.env.ADMIN_EMAIL && config.env.ADMIN_PASSWORD_BOOTSTRAP) {
    const adminPasswordHash = await hashPassword(config.env.ADMIN_PASSWORD_BOOTSTRAP);
    dashboardApiContext = { pool, workspaceId: DEFAULT_WORKSPACE_ID, logger, sessionSecret: config.env.SESSION_SECRET, adminEmail: config.env.ADMIN_EMAIL, adminPasswordHash };
    logger.info('dashboard api: enabled');
  }

  let enrichmentService: EnrichmentService | null = null;
  let enrichmentRuntime: EnrichmentRuntime | null = null;
  if (config.enrichment.enabled) {
    await ensureEnrichmentTable(pool);
    const provider = createProvider({ provider: config.enrichment.provider, apiKey: config.enrichment.apiKey, model: config.enrichment.model, timeoutMs: config.enrichment.timeoutMs });
    const costGuard = new CostGuard({ dailyCostCapUsd: config.enrichment.dailyCostLimitUsd, monthlyCostCapUsd: config.enrichment.monthlyCostLimitUsd, maxRequestsPerDay: config.enrichment.maxRequestsPerDay }, logger);
    enrichmentService = new EnrichmentService({ pool, logger, provider, costGuard, notifier, workspaceId: DEFAULT_WORKSPACE_ID, enabled: true, minBand: config.enrichment.minBand });
    // Valkey-backed async runner; alerts never depend on it.
    enrichmentRuntime = await startEnrichmentRuntime({
      valkeyUrl: config.env.VALKEY_URL,
      pool,
      service: enrichmentService,
      logger,
      workspaceId: DEFAULT_WORKSPACE_ID,
      minBand: config.enrichment.minBand,
    });
    const enqueueDue = (): void => {
      void enrichmentRuntime?.enqueueDue().catch((err: unknown) => {
        logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'enrichment enqueue failed');
      });
    };
    enqueueDue();
    const enrichmentTimer = setInterval(enqueueDue, 30_000);
    enrichmentTimer.unref();
    logger.info({ provider: config.enrichment.provider, minBand: config.enrichment.minBand }, 'enrichment: enabled');
  }

  const ctx: AppContext = {
    repo, notifier, dedup, clock, logger, metrics, metricsRegistry,
    workspaceId: DEFAULT_WORKSPACE_ID,
    alertMaxAgeSeconds: config.telegram.alertMaxAgeSeconds,
    connectors,
    ...(config.allowedOrigins.length > 0 ? { allowedOrigins: config.allowedOrigins } : {}),
    ...(config.telegram.ownerUserId ? { telegramOwnerUserId: config.telegram.ownerUserId } : {}),
    ...(config.telegram.webhookSecret ? { telegramWebhookSecret: config.telegram.webhookSecret } : {}),
    ...(config.telegram.webhookPathSecret ? { telegramWebhookPathSecret: config.telegram.webhookPathSecret } : {}),
    ...(telegramSourceRuntime ? { telegramSourceConnector: telegramSourceRuntime.connector, telegramSourceWebhookSecret: config.telegramSource.webhookSecret, ...(config.telegramSource.webhookPathSecret ? { telegramSourceWebhookPathSecret: config.telegramSource.webhookPathSecret } : {}) } : {}),
    ...(bridgeRouteContext ? { bridgeRouteContext } : {}),
    ...(dashboardApiContext ? { dashboardApiContext } : {}),
    ...(enrichmentService ? { enrichmentService } : {}),
    ...(fbBrowserConnector ? { fbBrowserConnector, fbBrowserWebhookSecret: config.fbBrowser.webhookSecret } : {}),
    ...(atsRuntime ? { atsConnector: atsRuntime.healthProvider } : {}),
    feedbackService,
  };

  const app = await buildApp(ctx);
  const port = Number.parseInt(process.env['PORT'] ?? '3000', 10);
  const host = process.env['HOST'] ?? '0.0.0.0';

  await app.listen({ port, host });
  logger.info({ port, host, threadsEnabled: config.threads.enabled, atsEnabled: config.ats.enabled }, 'openjob server listening');

  // Periodic reaper: notifications whose result write failed after dispatch
  // would otherwise strand in SENDING forever (no external worker exists).
  const reapStuckSending = setInterval(() => {
    void repo
      .reapStuckSendingNotifications(300)
      .then((count) => {
        if (count > 0) logger.warn({ count }, 'reaped stuck SENDING notifications');
      })
      .catch((err: unknown) => {
        logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'sending-reaper failed');
      });
  }, 60_000);
  reapStuckSending.unref();

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'shutting down');
    if (threadsRuntime) await threadsRuntime.stop(signal).catch((err) => logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'threads connector shutdown error'));
    if (xRuntime) await xRuntime.stop(signal).catch((err) => logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'X connector shutdown error'));
    if (blueskyRuntime) await blueskyRuntime.stop(signal).catch((err) => logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'bluesky connector shutdown error'));
    if (mastodonRuntime) await mastodonRuntime.stop(signal).catch((err) => logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'mastodon connector shutdown error'));
    if (telegramSourceRuntime) await telegramSourceRuntime.stop(signal).catch((err) => logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'telegram source connector shutdown error'));
    if (discordRuntime) await discordRuntime.stop(signal).catch((err) => logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'discord connector shutdown error'));
    if (atsRuntime) await atsRuntime.stop().catch((err) => logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'ats connector shutdown error'));
    if (jobboardsRuntime) await jobboardsRuntime.stop().catch((err) => logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'jobboards connector shutdown error'));
    if (redditRuntime) await redditRuntime.stop().catch((err) => logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'reddit connector shutdown error'));
    if (jobspyRuntime) await jobspyRuntime.stop().catch((err) => logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'jobspy connector shutdown error'));
    if (enrichmentRuntime) await enrichmentRuntime.close().catch((err) => logger.warn({ err: err instanceof Error ? err.message : String(err) }, 'enrichment runtime shutdown error'));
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
