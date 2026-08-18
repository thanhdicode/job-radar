import type { ConnectorHealth, ConnectorState } from '@job-radar/contracts';
import { processOpportunity, type ProcessDeps } from '@job-radar/core';
import type { DiscordConfig } from '@job-radar/config';
import type { Logger } from '@job-radar/observability';
import { likelyOpportunityCandidate } from '../shared/candidate-gate.js';
import {
  DiscordGatewayClient,
  computeIntents,
  type DiscordGatewayTransport,
} from './discord-gateway-client.js';
import {
  parseMessage,
  buildAdmittedDiscordMessage,
  classifyDispatch,
} from './discord-schemas.js';
import { admitDiscordMessage, type DiscordAdmissionResult } from './discord-allowlist.js';
import { mapDiscordMessage } from './discord-mapper.js';
import type { DiscordMetrics } from './discord-metrics.js';
import { setDiscordStateGauge } from './discord-metrics.js';

export interface DiscordConnectorConfig {
  sourceId: string;
  config: DiscordConfig;
  gatewayUrl: string;
}

export interface DiscordConnectorDeps {
  metrics: DiscordMetrics;
  process: ProcessDeps;
  logger: Logger;
  transport: DiscordGatewayTransport;
}

/**
 * Discord community source connector.
 *
 * Owns the Gateway client and applies the allowlist + bot/webhook + content
 * filters, runs the shared CandidateGate, maps admitted messages to the
 * canonical event and hands them to processOpportunity. No Discord-specific
 * scoring, dedup, persistence, or notification logic lives here.
 *
 * Backpressure: in-flight message processing is bounded by a simple
 * semaphore. When the queue is full, new messages are dropped (with a metric)
 * rather than blocking the Gateway event loop.
 */
export class DiscordConnector {
  private state: ConnectorState = 'STARTING';
  private lastEventAt: string | null = null;
  private lastSuccessAt: string | null = null;
  private lastErrorAt: string | null = null;
  private lastErrorCategory: string | null = null;
  private readonly client: DiscordGatewayClient;
  private inflight = 0;
  private readonly maxInflight: number;
  private readonly channelNameCache = new Map<string, string>();
  private readonly guildNameCache = new Map<string, string>();

  constructor(
    private readonly cfg: DiscordConnectorConfig,
    private readonly deps: DiscordConnectorDeps,
  ) {
    this.maxInflight = cfg.config.maxInflightMessages;
    const intents = computeIntents({
      messageContentIntent: cfg.config.messageContentIntent,
      includeThreads: cfg.config.includeThreads,
    });
    this.client = new DiscordGatewayClient(
      {
        botToken: cfg.config.botToken,
        gatewayUrl: cfg.gatewayUrl,
        intents,
        canResume: true,
        connectTimeoutMs: cfg.config.gatewayConnectTimeoutMs,
        idleTimeoutMs: cfg.config.gatewayIdleTimeoutMs,
        reconnectMinMs: cfg.config.reconnectMinMs,
        reconnectMaxMs: cfg.config.reconnectMaxMs,
        maxEventBytes: cfg.config.maxEventBytes,
      },
      { metrics: deps.metrics, logger: deps.logger, transport: deps.transport },
    );
    this.client.setDispatchHandler(async (evt) => this.handleDispatch(evt));
    // Sync connector state with Gateway client state changes.
    this.client.onStateChange((healthState) => {
      if (healthState === 'STOPPED' || healthState === 'AUTH_REQUIRED' || healthState === 'FAILED') {
        this.setState(healthState as ConnectorState);
      } else if (healthState === 'RUNNING') {
        this.setState('RUNNING');
      } else if (healthState === 'CONNECTING' || healthState === 'RECONNECTING') {
        if (this.state !== 'RUNNING') {
          this.setState(healthState as ConnectorState);
        }
      }
    });
  }

  getState(): ConnectorState {
    return this.state;
  }

  health(): ConnectorHealth {
    return {
      state: this.state,
      sourceId: this.cfg.sourceId,
      ...(this.lastEventAt ? { lastEventAt: this.lastEventAt } : {}),
      ...(this.lastSuccessAt ? { lastSuccessAt: this.lastSuccessAt } : {}),
      ...(this.lastErrorAt ? { lastErrorAt: this.lastErrorAt } : {}),
      ...(this.lastErrorCategory ? { reasonCode: this.lastErrorCategory } : {}),
    };
  }

  async start(): Promise<void> {
    if (this.state === 'RUNNING' || this.state === 'CONNECTING') return;
    this.setState('CONNECTING');
    this.deps.logger.info(
      { sourceId: this.cfg.sourceId, guildCount: this.cfg.config.allowedGuilds.filter((g) => g.enabled).length },
      'discord connector starting',
    );
    // Start the gateway client in the background; state transitions are
    // driven by the client's READY/RESUMED/close handlers via the gauge.
    this.client.start().catch((err) => {
      this.recordError(err);
    });
  }

  async stop(reason: string): Promise<void> {
    this.setState('STOPPED');
    await this.client.stop(reason);
  }

  private async handleDispatch(evt: { t: string; s: number | null; d: unknown }): Promise<void> {
    this.lastEventAt = new Date().toISOString();
    const kind = classifyDispatch(evt.t);
    if (kind !== 'MESSAGE_CREATE' && kind !== 'MESSAGE_UPDATE') return;
    const isEdit = kind === 'MESSAGE_UPDATE';

    let msg;
    try {
      msg = parseMessage(evt.d);
    } catch (err) {
      this.deps.metrics.invalidEventsTotal.inc();
      this.deps.logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'discord message parse failed',
      );
      return;
    }

    // Backpressure: drop if too many in-flight.
    if (this.inflight >= this.maxInflight) {
      this.deps.metrics.queueDroppedTotal.inc();
      this.deps.logger.warn(
        { inflight: this.inflight, max: this.maxInflight },
        'discord message dropped due to backpressure',
      );
      return;
    }
    this.inflight += 1;
    this.deps.metrics.queueDepth.set(this.inflight);
    try {
      await this.processMessage(msg, isEdit);
    } finally {
      this.inflight -= 1;
      this.deps.metrics.queueDepth.set(this.inflight);
    }
  }

  private async processMessage(
    msg: ReturnType<typeof parseMessage>,
    isEdit: boolean,
  ): Promise<void> {
    const admission = admitDiscordMessage(
      this.cfg.config,
      msg.guild_id,
      msg.channel_id,
      msg.content,
      msg.author.bot ?? false,
      Boolean(msg.webhook_id),
      isEdit,
      msg.thread?.id,
    );
    if (!admission.admitted) {
      this.recordAdmissionRejection(admission);
      return;
    }

    this.deps.metrics.messagesTotal.inc();
    this.lastSuccessAt = new Date().toISOString();

    if (!likelyOpportunityCandidate(msg.content)) {
      return;
    }

    this.deps.metrics.candidatesTotal.inc();

    const admitted = buildAdmittedDiscordMessage(msg, {
      channelName: this.channelNameCache.get(msg.channel_id),
      guildName: this.guildNameCache.get(msg.guild_id ?? '') ?? admission.guild?.name,
      isEdit,
    });
    const event = mapDiscordMessage(admitted, {
      sourceId: this.cfg.sourceId,
      receivedAt: new Date(),
      guild: admission.guild!,
    });

    try {
      await processOpportunity(event, this.deps.process);
      this.deps.metrics.ingestedTotal.inc();
      this.observeDetectionDelay(msg);
    } catch (err) {
      this.deps.logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'discord processOpportunity failed',
      );
      this.recordError(err);
    }
  }

  private observeDetectionDelay(msg: ReturnType<typeof parseMessage>): void {
    const publishedMs = Date.parse(msg.timestamp);
    if (!Number.isFinite(publishedMs)) return;
    const lag = Math.max(0, (Date.now() - publishedMs) / 1000);
    this.deps.metrics.detectionDelaySeconds.observe(lag);
  }

  private recordAdmissionRejection(admission: DiscordAdmissionResult): void {
    this.deps.metrics.allowlistRejectedTotal.labels(admission.reason).inc();
    if (admission.reason === 'bot_author_ignored') {
      this.deps.metrics.botMessagesIgnoredTotal.inc();
    }
    if (admission.reason === 'webhook_author_ignored') {
      this.deps.metrics.webhookMessagesIgnoredTotal.inc();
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
    setDiscordStateGauge(this.deps.metrics, state);
  }

  /** Exposed for tests to inspect the gateway client. */
  getClient(): DiscordGatewayClient {
    return this.client;
  }
}
