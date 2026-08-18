import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { processOpportunity } from '@job-radar/core';
import { createSyntheticEvent, SYNTHETIC_FIXTURES } from '../connectors/synthetic.js';
import type { AppContext } from '../health/routes.js';

const syntheticBodySchema = z
  .object({
    fixtureId: z.string().min(1).max(100).optional(),
    sourceEventId: z.string().min(1).max(512).optional(),
    text: z.string().max(100_000).optional(),
    title: z.string().max(500).optional(),
    canonicalUrl: z.string().max(4_096).optional(),
    languageHint: z.string().max(32).optional(),
    author: z
      .object({
        username: z.string().max(256).optional(),
        displayName: z.string().max(256).optional(),
      })
      .strict()
      .optional(),
    community: z
      .object({
        name: z.string().max(500).optional(),
        kind: z.enum(['group', 'channel', 'unknown']).optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .optional();

export function registerSyntheticRoute(app: FastifyInstance, ctx: AppContext): void {
  app.post('/dev/synthetic', async (req: FastifyRequest, reply: FastifyReply) => {
    const parsed = syntheticBodySchema.safeParse(req.body);
    if (!parsed.success) {
      reply.code(400).send({
        error: { code: 'INVALID_SYNTHETIC_PAYLOAD', message: 'invalid synthetic payload' },
      });
      return;
    }
    const body = parsed.data;

    if (body?.fixtureId && !SYNTHETIC_FIXTURES[body.fixtureId]) {
      reply.code(400).send({
        error: { code: 'UNKNOWN_FIXTURE', message: `unknown fixture: ${body.fixtureId}` },
      });
      return;
    }

    const event = createSyntheticEvent({
      fixtureId: body?.fixtureId ?? undefined,
      sourceEventId: body?.sourceEventId ?? undefined,
      text: body?.text ?? undefined,
      title: body?.title ?? undefined,
      canonicalUrl: body?.canonicalUrl ?? undefined,
      languageHint: body?.languageHint ?? undefined,
      author: body?.author ?? undefined,
      community: body?.community ?? undefined,
    });

    const result = await processOpportunity(event, {
      repo: ctx.repo,
      dedup: ctx.dedup,
      notifier: ctx.notifier,
      clock: ctx.clock,
      metrics: ctx.metrics,
      workspaceId: ctx.workspaceId,
      alertMaxAgeSeconds: ctx.alertMaxAgeSeconds,
    });

    reply.code(200).send({
      outcome: result.outcome,
      opportunityId: result.opportunityId,
      observationId: result.observation.observationId,
      score: {
        total: result.score.total,
        band: result.score.band,
        suppressed: result.score.suppressed,
        suppressionReasons: result.score.suppressionReasons,
      },
      notified: result.outcome === 'CREATED_AND_ALERTED',
      timestamps: result.timestamps,
    });
  });

  app.get('/dev/synthetic/fixtures', async (_req: FastifyRequest, reply: FastifyReply) => {
    reply.code(200).send({ fixtures: Object.keys(SYNTHETIC_FIXTURES) });
  });
}
