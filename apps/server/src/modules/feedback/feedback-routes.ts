/**
 * Scoring feedback routes.
 *
 * POST /api/feedback — record a user action on a scored observation.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { FEEDBACK_ACTIONS, type FeedbackAction } from '@job-radar/contracts';
import type { FeedbackService } from './feedback-service.js';

const feedbackSchema = z.object({
  // Must be a real observations.id (uuid) — the Postgres store enforces the FK.
  observationId: z.string().uuid(),
  action: z.enum(FEEDBACK_ACTIONS as unknown as [FeedbackAction, ...FeedbackAction[]]),
});

export type FeedbackBody = z.infer<typeof feedbackSchema>;

export interface FeedbackRouteContext {
  feedbackService: FeedbackService;
}

function sendError(reply: FastifyReply, statusCode: number, error: string, message: string): void {
  reply.code(statusCode).send({ error, message });
}

/**
 * Register feedback routes on the Fastify instance.
 *
 * POST /api/feedback — { observationId, action } → { saved: true }
 */
export function registerFeedbackRoutes(app: FastifyInstance, ctx: FeedbackRouteContext): void {
  app.post(
    '/api/feedback',
    async (req: FastifyRequest<{ Body: unknown }>, reply: FastifyReply): Promise<void> => {
      const parsed = feedbackSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(reply, 400, 'INVALID_BODY', parsed.error.issues[0]?.message ?? 'Invalid request body');
        return;
      }
      const { observationId, action } = parsed.data;
      await ctx.feedbackService.recordFeedback(observationId, action);
      reply.code(200).send({ saved: true });
    },
  );
}
