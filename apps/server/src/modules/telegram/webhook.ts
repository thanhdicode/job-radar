import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { handleTelegramCallback } from '../telegram/callbacks.js';
import type { AppContext } from '../health/routes.js';

export function registerTelegramWebhookRoute(app: FastifyInstance, ctx: AppContext): void {
  const pathSecret = ctx.telegramWebhookPathSecret
    ? `/webhooks/telegram/${ctx.telegramWebhookPathSecret}`
    : '/webhooks/telegram';

  app.post(pathSecret, async (req: FastifyRequest, reply: FastifyReply) => {
    // Validate Telegram secret header if configured.
    if (ctx.telegramWebhookSecret) {
      const headerSecret = req.headers['x-telegram-bot-api-secret-token'] as string | undefined;
      if (headerSecret !== ctx.telegramWebhookSecret) {
        reply.code(401).send({ error: { code: 'UNAUTHORIZED', message: 'invalid secret token' } });
        return;
      }
    }

    const callbackDeps = {
      repo: ctx.repo,
      logger: ctx.logger,
      ...(ctx.telegramOwnerUserId ? { ownerUserId: ctx.telegramOwnerUserId } : {}),
    };
    await handleTelegramCallback(req, reply, callbackDeps);
  });
}
