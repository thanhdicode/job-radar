import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { TelegramSourceConnector } from './telegram-source-connector.js';

/**
 * Register the Telegram community source webhook route.
 *
 * The path is `/webhooks/telegram-source/{pathSecret}` (or `/webhooks/telegram-source`
 * when no path secret is configured). The `X-Telegram-Bot-Api-Secret-Token`
 * header is validated against the configured webhook secret.
 *
 * This route is INDEPENDENT from the existing alert-bot webhook at
 * `/webhooks/telegram[/{pathSecret}]` used for callback_query handling. The
 * two bots use separate tokens and never compete for the same webhook path.
 */
export function registerTelegramSourceWebhookRoute(
  app: FastifyInstance,
  opts: {
    connector: TelegramSourceConnector;
    webhookSecret: string;
    webhookPathSecret: string;
  },
): void {
  const pathSecret = opts.webhookPathSecret
    ? `/webhooks/telegram-source/${opts.webhookPathSecret}`
    : '/webhooks/telegram-source';

  // High-volume community feed: the GLOBAL 100/min limiter would 429 mid-stream
  // once a busy supergroup passes ~100 updates/min. All requests here are
  // already authenticated via X-Telegram-Bot-Api-Secret-Token.
  app.post(
    pathSecret,
    {
      config: {
        rateLimit: { max: 600, timeWindow: '1 minute' },
      },
    },
    async (req: FastifyRequest, reply: FastifyReply) => {
    if (opts.webhookSecret) {
      const headerSecret = req.headers['x-telegram-bot-api-secret-token'] as string | undefined;
      if (headerSecret !== opts.webhookSecret) {
        reply.code(401).send({ error: { code: 'UNAUTHORIZED', message: 'invalid secret token' } });
        return;
      }
    }

    // Body size is bounded by Fastify's bodyLimit. Validate it is an object.
    if (!req.body || typeof req.body !== 'object') {
      reply.code(400).send({ error: { code: 'BAD_REQUEST', message: 'invalid body' } });
      return;
    }

    // Always enqueue and return 200 to Telegram to avoid redelivery storms.
    // The connector records schema failures via metrics/health internally.
    opts.connector.ingest(req.body);
    reply.code(200).send({ ok: true });
    },
  );
}
