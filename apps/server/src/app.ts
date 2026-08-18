import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from './modules/health/routes.js';
import { registerHealthRoutes, registerMetricsRoute } from './modules/health/routes.js';
import { registerSyntheticRoute } from './modules/ingestion/synthetic-route.js';
import { registerTelegramWebhookRoute } from './modules/telegram/webhook.js';
import { registerTelegramSourceWebhookRoute } from './modules/connectors/telegram-source/telegram-source-webhook.js';
import { registerBridgeRoutes } from './modules/bridge/bridge-routes.js';
import { registerDashboardApiRoutes } from './modules/dashboard/dashboard-api.js';
import { registerFbBrowserWebhookRoute } from './modules/connectors/facebook-browser/fb-browser-webhook.js';

export async function buildApp(ctx: AppContext): Promise<FastifyInstance> {
  const app = Fastify({
    logger: false,
    bodyLimit: 256 * 1024,
  });

  app.decorate('appContext', ctx);

  registerHealthRoutes(app);
  registerMetricsRoute(app, ctx);
  registerSyntheticRoute(app, ctx);
  registerTelegramWebhookRoute(app, ctx);

  // Telegram community source webhook — separate from the alert-bot webhook.
  // Only registered when a Telegram source connector is provided.
  if (ctx.telegramSourceConnector && ctx.telegramSourceWebhookSecret) {
    registerTelegramSourceWebhookRoute(app, {
      connector: ctx.telegramSourceConnector,
      webhookSecret: ctx.telegramSourceWebhookSecret,
      webhookPathSecret: ctx.telegramSourceWebhookPathSecret ?? '',
    });
  }

  // Android companion bridge — Facebook notification ingestion.
  // Only registered when a bridge context is provided.
  if (ctx.bridgeRouteContext) {
    registerBridgeRoutes(app, ctx.bridgeRouteContext);
  }

  // Dashboard control plane API — never participates in hot path.
  if (ctx.dashboardApiContext) {
    registerDashboardApiRoutes(app, ctx.dashboardApiContext);
  }

  // Facebook browser crawler — receives matched posts from the Python crawler.
  if (ctx.fbBrowserConnector) {
    registerFbBrowserWebhookRoute(app, {
      connector: ctx.fbBrowserConnector,
      logger: ctx.logger,
    });
  }

  return app;
}

export async function closeApp(app: FastifyInstance): Promise<void> {
  await app.close();
}
