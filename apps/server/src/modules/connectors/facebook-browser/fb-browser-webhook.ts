import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Logger } from '@openjob/observability';
import { webhookPayloadSchema } from './fb-browser-schemas.js';
import type { FbBrowserConnector } from './fb-browser-connector.js';

/**
 * Register the Facebook browser crawler webhook route.
 *
 * The Python crawler POSTs matched job posts to this endpoint.
 * Route: POST /api/internal/fb-event
 */
export function registerFbBrowserWebhookRoute(
  app: FastifyInstance,
  opts: {
    connector: FbBrowserConnector;
    logger: Logger;
    webhookSecret: string;
  },
): void {
  // Crawler bursts can exceed the GLOBAL 100/min limiter; this route is
  // internal (crawler → server) and schema-validated per payload.
  app.post(
    '/api/internal/fb-event',
    {
      config: {
        rateLimit: { max: 600, timeWindow: '1 minute' },
      },
    },
    async (req: FastifyRequest, reply: FastifyReply) => {
    const { connector, logger } = opts;

    const headerSecret = req.headers['x-openjob-fb-webhook-secret'];
    if (headerSecret !== opts.webhookSecret) {
      reply.code(401);
      return { error: 'unauthorized' };
    }

    if (!req.body || typeof req.body !== 'object') {
      reply.code(400);
      return { error: 'missing_body' };
    }

    const parsed = webhookPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      logger.warn(
        { errors: parsed.error.issues },
        'fb browser webhook validation failed',
      );
      reply.code(400);
      return {
        error: 'validation_failed',
        details: parsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message),
      };
    }

    try {
      const result = await connector.ingestWebhookPayload(parsed.data);
      if (result.errors > 0) {
        reply.code(502);
        return { ok: false, ...result };
      }
      reply.code(200);
      return {
        ok: true,
        ...result,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error({ err: msg }, 'fb browser webhook processing error');
      reply.code(500);
      return { error: 'internal_error', message: msg };
    }
    },
  );
}
