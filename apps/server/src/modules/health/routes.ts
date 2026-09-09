import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { NotificationDispatcher, ConnectorHealth } from '@openjob/contracts';
import type { OpportunityRepository } from '@openjob/database';
import type { DedupEngine } from '@openjob/core';
import type { Clock } from '@openjob/contracts';
import type { Logger, HotPathMetrics, Registry } from '@openjob/observability';
import type { TelegramSourceConnector } from '../connectors/telegram-source/telegram-source-connector.js';
import type { BridgeRouteContext } from '../bridge/bridge-routes.js';
import type { DashboardApiContext } from '../dashboard/dashboard-api.js';
import type { EnrichmentService } from '../enrichment/enrichment-service.js';
import type { FbBrowserConnector } from '../connectors/facebook-browser/fb-browser-connector.js';
import type { FeedbackService } from '../feedback/feedback-service.js';

/** A connector that can report its own health. */
export interface ConnectorHealthProvider {
  health(): ConnectorHealth;
}

export interface AppContext {
  repo: OpportunityRepository;
  notifier: NotificationDispatcher;
  dedup: DedupEngine;
  clock: Clock;
  logger: Logger;
  metrics: HotPathMetrics;
  metricsRegistry: Registry;
  workspaceId: string;
  alertMaxAgeSeconds: number;
  telegramOwnerUserId?: string;
  telegramWebhookSecret?: string;
  telegramWebhookPathSecret?: string;
  /** Telegram community source connector (inbound). */
  telegramSourceConnector?: TelegramSourceConnector;
  telegramSourceWebhookSecret?: string;
  telegramSourceWebhookPathSecret?: string;
  /** Android companion bridge context. */
  bridgeRouteContext?: BridgeRouteContext;
  /** Dashboard API context (control plane only). */
  dashboardApiContext?: DashboardApiContext;
  /** AI enrichment service (async, never blocks hot path). */
  enrichmentService?: EnrichmentService;
  /** Facebook browser crawler connector (webhook receiver). */
  fbBrowserConnector?: FbBrowserConnector;
  fbBrowserWebhookSecret?: string;
  /** Scoring feedback service (user actions on scored opportunities). */
  feedbackService?: FeedbackService;
  /** Registered connectors that contribute to /health/connectors. */
  allowedOrigins?: string[];
  connectors?: ReadonlyMap<string, ConnectorHealthProvider>;
}

declare module 'fastify' {
  interface FastifyInstance {
    appContext: AppContext;
  }
}

export async function healthLive(_req: FastifyRequest, reply: FastifyReply): Promise<void> {
  reply.code(200).send({ status: 'live' });
}

export async function healthReady(
  req: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const ctx = req.server.appContext;
  const connectors = ctx.connectors;
  const connectorSummary: Record<string, { state: string; sourceId: string }> = {};
  let allConnectorsOk = true;
  if (connectors) {
    for (const [name, provider] of connectors) {
      const h = provider.health();
      connectorSummary[name] = { state: h.state, sourceId: h.sourceId };
      // A connector in AUTH_REQUIRED or FAILED makes readiness report degraded,
      // but a transient DEGRADED/RATE_LIMITED does not fail server readiness.
      if (h.state === 'AUTH_REQUIRED' || h.state === 'FAILED') {
        allConnectorsOk = false;
      }
    }
  }
  // Server readiness is based on the core pipeline. One connector's transient
  // failure must NOT make the whole server not-ready.
  reply.code(200).send({
    status: allConnectorsOk ? 'ready' : 'degraded',
    connectors: connectorSummary,
  });
}

export function registerHealthRoutes(app: FastifyInstance): void {
  app.get('/health/live', healthLive);
  app.get('/health/ready', healthReady);
  app.get('/health/connectors', async (req: FastifyRequest, reply: FastifyReply) => {
    const ctx = req.server.appContext;
    const out: Record<string, ConnectorHealth> = {};
    if (ctx.connectors) {
      for (const [name, provider] of ctx.connectors) {
        out[name] = provider.health();
      }
    }
    reply.code(200).send({ connectors: out });
  });
}

export function registerMetricsRoute(app: FastifyInstance, ctx: AppContext): void {
  app.get('/metrics', async (_req: FastifyRequest, reply: FastifyReply) => {
    reply.type('text/plain').send(await ctx.metricsRegistry.metrics());
  });
}
