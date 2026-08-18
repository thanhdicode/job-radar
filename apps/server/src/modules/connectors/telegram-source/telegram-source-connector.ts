import type { ConnectorHealth, ConnectorState } from '@job-radar/contracts';
import { processOpportunity, type ProcessDeps } from '@job-radar/core';
import type { TelegramSourceConfig } from '@job-radar/config';
import type { Logger } from '@job-radar/observability';
import { likelyOpportunityCandidate } from '../shared/candidate-gate.js';
import { parseTelegramUpdate } from './telegram-source-schemas.js';
import {
  admitTelegramMessage,
  type AdmissionResult,
} from './telegram-source-allowlist.js';
import { mapTelegramMessage } from './telegram-source-mapper.js';
import type { AdmittedTelegramMessage, TelegramMessage } from './telegram-source-types.js';
import type { TelegramSourceMetrics } from './telegram-source-metrics.js';
import { setTelegramSourceStateGauge } from './telegram-source-metrics.js';

export interface TelegramSourceConnectorConfig {
  sourceId: string;
  config: TelegramSourceConfig;
}

export interface TelegramSourceConnectorDeps {
  metrics: TelegramSourceMetrics;
  process: ProcessDeps;
  logger: Logger;
}

/**
 * Telegram community source connector.
 *
 * Receives validated Telegram Bot API updates via the source webhook route,
 * applies the allowlist + chat-type + bot-loop + content filters, runs the
 * shared CandidateGate, maps admitted messages to the canonical event and
 * hands them to processOpportunity. No Telegram-specific scoring, dedup,
 * persistence, or notification logic lives here.
 *
 * Health reflects configuration/webhook readiness and processing failures,
 * NOT message volume — communities can be quiet for long stretches.
 */
export class TelegramSourceConnector {
  private state: ConnectorState = 'STARTING';
  private lastUpdateAt: string | null = null;
  private lastAcceptedMessageAt: string | null = null;
  private lastCandidateAt: string | null = null;
  private lastErrorAt: string | null = null;
  private lastErrorCategory: string | null = null;
  private readonly abortController = new AbortController();
  private processingChain = Promise.resolve();
  private stopped = false;

  constructor(
    private readonly cfg: TelegramSourceConnectorConfig,
    private readonly deps: TelegramSourceConnectorDeps,
  ) {}

  getState(): ConnectorState {
    return this.state;
  }

  health(): ConnectorHealth {
    return {
      state: this.state,
      sourceId: this.cfg.sourceId,
      ...(this.lastUpdateAt ? { lastEventAt: this.lastUpdateAt } : {}),
      ...(this.lastAcceptedMessageAt ? { lastSuccessAt: this.lastAcceptedMessageAt } : {}),
      ...(this.lastErrorAt ? { lastErrorAt: this.lastErrorAt } : {}),
      ...(this.lastErrorCategory ? { reasonCode: this.lastErrorCategory } : {}),
    };
  }

  async start(): Promise<void> {
    if (this.state === 'RUNNING') return;
    this.setState('RUNNING');
    this.deps.logger.info(
      { sourceId: this.cfg.sourceId, chatCount: this.cfg.config.allowedChats.filter((c) => c.enabled).length },
      'telegram source connector ready (webhook-driven)',
    );
  }

  async stop(reason: string): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    this.abortController.abort();
    this.setState('STOPPED');
    await this.processingChain.catch(() => {});
    this.deps.logger.info({ sourceId: this.cfg.sourceId, reason }, 'telegram source connector stopped');
  }

  /**
   * Wait for all in-flight update processing to complete. Used by tests for
   * deterministic assertions; not needed in production where the webhook
   * always returns 200 immediately.
   */
  async waitForIdle(): Promise<void> {
    await this.processingChain.catch(() => {});
  }

  /**
   * Ingest a raw Telegram webhook update body. Called by the Fastify webhook
   * route handler. Never throws — errors are recorded as health/metrics and
   * the webhook returns 200 to Telegram to avoid redelivery storms.
   */
  ingest(rawUpdate: unknown): void {
    if (this.stopped) return;
    this.processingChain = this.processingChain
      .then(() => this.handleUpdate(rawUpdate))
      .catch((err) => this.recordError(err));
  }

  private async handleUpdate(rawUpdate: unknown): Promise<void> {
    const now = new Date();
    this.lastUpdateAt = now.toISOString();
    this.deps.metrics.updatesTotal.inc();
    this.deps.metrics.lastUpdateTimestamp.set(Date.now() / 1000);

    let parsed;
    try {
      parsed = parseTelegramUpdate(rawUpdate);
    } catch (err) {
      this.deps.metrics.invalidUpdatesTotal.inc();
      this.deps.logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'telegram source update failed schema validation',
      );
      return;
    }

    if (parsed.kind === 'other' || !parsed.message) {
      // callback_query / service messages / unsupported — ignore silently.
      return;
    }

    const message = parsed.message;
    const text = extractText(message);
    const chatType = message.chat.type;
    const authorIsBot = message.from?.is_bot ?? false;

    const admission = admitTelegramMessage(
      this.cfg.config,
      message.chat.id,
      chatType,
      text,
      authorIsBot,
      parsed.isEdit,
    );

    if (!admission.admitted) {
      this.recordAdmissionRejection(admission);
      return;
    }

    this.deps.metrics.messagesTotal.labels(chatType).inc();
    this.lastAcceptedMessageAt = new Date().toISOString();

    if (!likelyOpportunityCandidate(text)) {
      return;
    }

    this.deps.metrics.candidatesTotal.inc();
    this.lastCandidateAt = new Date().toISOString();

    const admitted = buildAdmittedMessage(message, text, parsed.isEdit);
    const event = mapTelegramMessage(admitted, {
      sourceId: this.cfg.sourceId,
      receivedAt: now,
      chat: admission.chat!,
    });

    try {
      await processOpportunity(event, this.deps.process);
      this.deps.metrics.ingestedTotal.inc();
      this.observeDetectionDelay(message, now);
    } catch (err) {
      this.deps.logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'telegram source processOpportunity failed',
      );
      this.recordError(err);
    }
  }

  private observeDetectionDelay(message: TelegramMessage, receivedAt: Date): void {
    const publishedMs = message.date * 1000;
    if (!Number.isFinite(publishedMs)) return;
    const lag = Math.max(0, (receivedAt.getTime() - publishedMs) / 1000);
    this.deps.metrics.detectionDelaySeconds.observe(lag);
  }

  private recordAdmissionRejection(admission: AdmissionResult): void {
    this.deps.metrics.allowlistRejectedTotal.labels(admission.reason).inc();
    if (admission.reason === 'bot_author_ignored') {
      this.deps.metrics.botMessagesIgnoredTotal.inc();
    }
    if (admission.reason === 'empty_message') {
      this.deps.metrics.emptyMessagesTotal.inc();
    }
  }

  private recordError(err: unknown): void {
    this.lastErrorAt = new Date().toISOString();
    this.lastErrorCategory = err instanceof Error ? err.name : 'UNKNOWN';
    if (this.state === 'RUNNING') {
      this.setState('DEGRADED');
    }
  }

  private setState(state: ConnectorState): void {
    this.state = state;
    setTelegramSourceStateGauge(this.deps.metrics, state);
  }
}

function extractText(message: TelegramMessage): string {
  const text = message.text ?? message.caption ?? '';
  return text;
}

function buildAdmittedMessage(
  message: TelegramMessage,
  text: string,
  isEdit: boolean,
): AdmittedTelegramMessage {
  const isForwarded = Boolean(message.forward_from || message.forward_from_chat);
  return {
    chatId: message.chat.id,
    chatType: message.chat.type,
    chatTitle: message.chat.title,
    chatUsername: message.chat.username,
    messageId: message.message_id,
    messageThreadId: message.message_thread_id,
    text,
    authorId: message.from?.id,
    authorIsBot: message.from?.is_bot ?? false,
    authorUsername: message.from?.username,
    authorFirstName: message.from?.first_name,
    authorLastName: message.from?.last_name,
    senderChatId: message.sender_chat?.id,
    senderChatTitle: message.sender_chat?.title,
    publishedAt: new Date(message.date * 1000),
    isEdit,
    isForwarded,
    replyToMessageId: message.reply_to_message?.message_id,
  };
}
