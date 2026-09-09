import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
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
import { registerFeedbackRoutes } from './modules/feedback/feedback-routes.js';

export async function buildApp(ctx: AppContext): Promise<FastifyInstance> {
  const app = Fastify({
    logger: false,
    bodyLimit: 256 * 1024,
  });

  app.decorate('appContext', ctx);

  // === Security: CORS ===
  await app.register(cors, {
    origin: ctx.allowedOrigins && ctx.allowedOrigins.length > 0
      ? ctx.allowedOrigins
      : ['http://localhost:3000', 'http://localhost:3001'],
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Telegram-Bot-Api-Secret-Token'],
    credentials: true,
  });

  // === Security: Rate Limiting ===
  await app.register(rateLimit, {
    global: true,
    max: 100,
    timeWindow: '1 minute',
    errorResponseBuilder: (req, context) => ({
      statusCode: 429,
      error: 'Too Many Requests',
      message: `Rate limit exceeded. Retry in ${context.after}`,
      retryAfter: context.after,
    }),
    keyGenerator: (req) => {
      const secret = req.headers['x-telegram-bot-api-secret-token'];
      if (secret) return `telegram:${secret}`;
      return req.ip;
    },
  });

  registerHealthRoutes(app);
  registerMetricsRoute(app, ctx);
  registerSyntheticRoute(app, ctx);
  registerTelegramWebhookRoute(app, ctx);

  if (ctx.telegramSourceConnector && ctx.telegramSourceWebhookSecret) {
    registerTelegramSourceWebhookRoute(app, {
      connector: ctx.telegramSourceConnector,
      webhookSecret: ctx.telegramSourceWebhookSecret,
      webhookPathSecret: ctx.telegramSourceWebhookPathSecret ?? '',
    });
  }

  if (ctx.bridgeRouteContext) {
    registerBridgeRoutes(app, ctx.bridgeRouteContext);
  }

  if (ctx.dashboardApiContext) {
    registerDashboardApiRoutes(app, ctx.dashboardApiContext);
  }

  if (ctx.fbBrowserConnector && ctx.fbBrowserWebhookSecret) {
    registerFbBrowserWebhookRoute(app, {
      connector: ctx.fbBrowserConnector,
      logger: ctx.logger,
      webhookSecret: ctx.fbBrowserWebhookSecret,
    });
  }

  if (ctx.feedbackService) {
    registerFeedbackRoutes(app, { feedbackService: ctx.feedbackService });
  }

  return app;
}

export async function closeApp(app: FastifyInstance): Promise<void> {
  await app.close();
}
