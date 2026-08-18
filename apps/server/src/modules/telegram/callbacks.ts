import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { OpportunityRepository } from '@job-radar/database';
import type { FeedbackKind, OpportunityStatus } from '@job-radar/contracts';
import type { Logger } from '@job-radar/observability';

export interface CallbackPayload {
  action: string;
  opportunityId: string;
}

function parseCallbackData(data: string): CallbackPayload | null {
  const sep = data.indexOf('|');
  if (sep < 0) return null;
  return { action: data.slice(0, sep), opportunityId: data.slice(sep + 1) };
}

const ACTION_TO_FEEDBACK: Record<string, FeedbackKind> = {
  notrel: 'NOT_RELEVANT',
};

const ACTION_TO_STATUS: Record<string, OpportunityStatus> = {
  save: 'VIEWED',
  contacted: 'CONTACTED',
  notrel: 'IGNORED',
};

export interface TelegramCallbackDeps {
  repo: OpportunityRepository;
  logger: Logger;
  ownerUserId?: string;
}

const telegramUpdateSchema = z
  .object({
    callback_query: z
      .object({
        from: z
          .object({ id: z.union([z.number(), z.string()]) })
          .passthrough()
          .optional(),
        data: z.string().max(512).optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export async function handleTelegramCallback(
  req: FastifyRequest,
  reply: FastifyReply,
  deps: TelegramCallbackDeps,
): Promise<void> {
  const parsed = telegramUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    reply.code(400).send({ error: { code: 'BAD_REQUEST', message: 'invalid body' } });
    return;
  }

  const callbackQuery = parsed.data.callback_query;
  if (!callbackQuery) {
    reply.code(200).send({ ok: true });
    return;
  }

  const fromId = callbackQuery.from?.id;
  if (deps.ownerUserId && String(fromId) !== deps.ownerUserId) {
    deps.logger.warn({ fromId }, 'unauthorized telegram callback rejected');
    reply.code(403).send({ error: { code: 'UNAUTHORIZED', message: 'callback not from owner' } });
    return;
  }

  const data = callbackQuery.data;
  if (!data) {
    reply.code(200).send({ ok: true });
    return;
  }

  const payload = parseCallbackData(data);
  if (!payload) {
    reply.code(200).send({ ok: true });
    return;
  }

  const { action, opportunityId } = payload;
  const occurredAt = new Date();
  const actor = String(fromId ?? 'unknown');

  if (action === 'copy') {
    // Copy reply: just acknowledge; the client copies text. No DB change needed for Phase 0.
    reply.code(200).send({ ok: true });
    return;
  }

  if (action === 'noop') {
    reply.code(200).send({ ok: true });
    return;
  }

  const feedbackKind = ACTION_TO_FEEDBACK[action];
  if (feedbackKind) {
    await deps.repo.addFeedback({
      opportunityId,
      kind: feedbackKind,
      createdAt: occurredAt,
    });
  }

  const targetStatus = ACTION_TO_STATUS[action];
  if (targetStatus) {
    const currentStatus = await deps.repo.getOpportunityStatus(opportunityId);
    await deps.repo.addStatusEvent({
      opportunityId,
      fromStatus: currentStatus,
      toStatus: targetStatus,
      actor,
      source: 'TELEGRAM',
      occurredAt,
    });
  }

  reply.code(200).send({ ok: true });
}
