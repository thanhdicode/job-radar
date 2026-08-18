import type { Logger } from '@job-radar/observability';
import {
  DiscordOp,
  DiscordCloseCode,
  DiscordIntent,
  type DiscordGatewayEvent,
} from './discord-types.js';
import {
  parseGatewayEvent,
  parseHelloEvent,
  parseDispatchEvent,
  parseReadyData,
  classifyDispatch,
} from './discord-schemas.js';
import { DiscordError, classifyCloseCode } from './discord-errors.js';
import { computeBackoff, sleep } from '../shared/reconnect-backoff.js';
import type { DiscordMetrics } from './discord-metrics.js';
import { setDiscordStateGauge } from './discord-metrics.js';

/**
 * Transport abstraction for the Discord Gateway WebSocket. The production
 * implementation uses the Node.js built-in `WebSocket`; tests inject a fake.
 */
export interface DiscordGatewayTransport {
  /** Connect to the given URL with the given headers. */
  connect(url: string, opts: { headers?: Record<string, string> }): Promise<void>;
  /** Send a string message. Throws if the socket is not open. */
  send(data: string): void;
  /** Close the socket with the given code and reason. */
  close(code?: number, reason?: string): void;
  /** Register handlers. Replacing handlers is allowed. */
  onMessage(handler: (data: string) => void): void;
  onClose(handler: (code: number | undefined, reason: string) => void): void;
  onError(handler: (err: unknown) => void): void;
  /** True when the socket is in the OPEN state. */
  isOpen(): boolean;
}

export interface DiscordGatewayClientConfig {
  botToken: string;
  /** Discord Gateway URL (e.g. wss://gateway.discord.gg/?v=10&encoding=json). */
  gatewayUrl: string;
  /** Intent bitmask. */
  intents: number;
  /** Whether to request resume on reconnect when a session id is available. */
  canResume: boolean;
  connectTimeoutMs: number;
  idleTimeoutMs: number;
  reconnectMinMs: number;
  reconnectMaxMs: number;
  maxEventBytes: number;
}

export interface DiscordGatewayClientDeps {
  metrics: DiscordMetrics;
  logger: Logger;
  transport: DiscordGatewayTransport;
  /** Optional fixed clock for tests. */
  now?: () => Date;
}

export type GatewayDispatchHandler = (event: {
  t: string;
  s: number | null;
  d: unknown;
}) => Promise<void>;

/**
 * Discord Gateway client.
 *
 * Implements the full Gateway lifecycle:
 * - HELLO -> IDENTIFY (or RESUME when a session id and sequence are available)
 * - HEARTBEAT on the interval dictated by HELLO
 * - HEARTBEAT_ACK tracking (reconnect if ACK is missed)
 * - Sequence number tracking for resume
 * - READY -> capture session id
 * - RESUMED -> clear reconnect state
 * - INVALID_SESSION -> re-identify (with backoff)
 * - RECONNECT opcode -> reconnect (with backoff)
 * - Close code classification: fatal codes (auth/intent) stop the client;
 *   transient codes trigger bounded full-jitter reconnect
 * - Graceful shutdown via stop()
 *
 * The client does NOT interpret MESSAGE_CREATE content — it forwards all
 * DISPATCH events to the configured handler. The connector layer applies
 * allowlist/CandidateGate/mapper/processOpportunity.
 */
export class DiscordGatewayClient {
  private readonly cfg: DiscordGatewayClientConfig;
  private readonly deps: DiscordGatewayClientDeps;
  private sessionId: string | null = null;
  private botUserId: string | null = null;
  private lastSequence: number | null = null;
  private heartbeatIntervalMs: number | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private lastHeartbeatAck = true;
  private reconnectAttempt = 0;
  private stopped = false;
  private state: 'IDLE' | 'CONNECTING' | 'IDENTIFYING' | 'RUNNING' | 'RECONNECTING' | 'STOPPED' | 'FATAL' = 'IDLE';
  private dispatchHandler: GatewayDispatchHandler | null = null;
  private stateChangeHandler: ((state: string) => void) | null = null;
  private readonly abortController = new AbortController();
  private connectPromise: Promise<void> | null = null;

  constructor(cfg: DiscordGatewayClientConfig, deps: DiscordGatewayClientDeps) {
    this.cfg = cfg;
    this.deps = deps;
  }

  setDispatchHandler(handler: GatewayDispatchHandler): void {
    this.dispatchHandler = handler;
  }

  /** Register a callback invoked whenever the internal state changes. */
  onStateChange(handler: (state: string) => void): void {
    this.stateChangeHandler = handler;
  }

  getState(): typeof this.state {
    return this.state;
  }

  isFatal(): boolean {
    return this.state === 'FATAL';
  }

  async start(): Promise<void> {
    if (this.state !== 'IDLE') return;
    await this.connectLoop();
  }

  async stop(reason: string): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    this.abortController.abort();
    this.clearTimers();
    try {
      this.deps.transport.close(DiscordCloseCode.UNKNOWN_ERROR, `client stop: ${reason}`);
    } catch {
      // Ignore close errors during shutdown.
    }
    this.setState('STOPPED');
    // Allow the connect loop to observe the abort.
    await this.connectPromise?.catch(() => {});
  }

  private async connectLoop(): Promise<void> {
    this.connectPromise = this.runConnectLoop();
    await this.connectPromise;
  }

  private async runConnectLoop(): Promise<void> {
    while (!this.stopped && this.getState() !== 'FATAL') {
      try {
        await this.connectAndRun();
        if (this.stopped || this.getState() === 'FATAL') break;
        // Socket closed cleanly; reconnect with backoff if retryable.
      } catch (err) {
        if (this.stopped) break;
        this.recordError(err);
        if (err instanceof DiscordError && !err.retryable) {
          this.setState('FATAL');
          break;
        }
      }
      if (this.stopped || this.getState() === 'FATAL') break;
      // Backoff before reconnecting.
      this.reconnectAttempt += 1;
      const backoff = computeBackoff(this.reconnectAttempt, {
        baseMs: this.cfg.reconnectMinMs,
        maxMs: this.cfg.reconnectMaxMs,
      });
      this.setState('RECONNECTING');
      this.deps.metrics.reconnectsTotal.labels('backoff').inc();
      this.deps.logger.info(
        { attempt: this.reconnectAttempt, delayMs: backoff.delayMs },
        'discord gateway reconnect backoff',
      );
      await sleep(backoff.delayMs, this.abortController.signal);
    }
    if (this.state !== 'FATAL' && this.state !== 'STOPPED') {
      this.setState('STOPPED');
    }
  }

  private async connectAndRun(): Promise<void> {
    this.setState('CONNECTING');
    this.deps.metrics.connectionsTotal.inc();

    await this.deps.transport.connect(this.cfg.gatewayUrl, {});
    this.deps.transport.onMessage((data) => {
      void this.handleRawMessage(data);
    });
    this.deps.transport.onClose((code, reason) => {
      this.handleClose(code, reason);
    });
    this.deps.transport.onError((err) => {
      this.deps.logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'discord gateway transport error',
      );
    });

    // Wait for HELLO and complete the session; this throws on fatal close.
    await this.waitForSession();
  }

  private async waitForSession(): Promise<void> {
    // The session is "complete" when the socket closes, a fatal error occurs,
    // or stop() is called. READY/RESUMED set state to RUNNING.
    return new Promise<void>((resolve) => {
      const check = (): void => {
        if (this.stopped || this.state === 'FATAL' || this.state === 'STOPPED') {
          resolve();
        }
      };
      // Poll state — the socket close handler resolves this via state changes.
      const interval = setInterval(() => {
        check();
        if (this.stopped || this.state === 'FATAL' || this.state === 'STOPPED') {
          clearInterval(interval);
        }
      }, 50);
      // Safety: also resolve when the socket is no longer open AND we are not
      // in the middle of an identify/hello sequence (handled by state).
      this.sessionResolve = () => {
        clearInterval(interval);
        resolve();
      };
    });
  }

  private sessionResolve: (() => void) | null = null;

  private resolveSession(): void {
    if (this.sessionResolve) {
      const fn = this.sessionResolve;
      this.sessionResolve = null;
      fn();
    }
  }

  private async handleRawMessage(raw: string): Promise<void> {
    if (raw.length > this.cfg.maxEventBytes) {
      this.deps.metrics.invalidEventsTotal.inc();
      this.deps.logger.warn({ bytes: raw.length }, 'discord gateway event exceeds max bytes');
      return;
    }
    this.resetIdleTimer();
    let evt: DiscordGatewayEvent;
    try {
      evt = parseGatewayEvent(JSON.parse(raw));
    } catch (err) {
      this.deps.metrics.invalidEventsTotal.inc();
      this.deps.logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'discord gateway event parse failed',
      );
      return;
    }

    this.deps.metrics.lastEventTimestamp.set(Date.now() / 1000);

    switch (evt.op) {
      case DiscordOp.HELLO:
        await this.handleHello(evt);
        break;
      case DiscordOp.HEARTBEAT_ACK:
        this.lastHeartbeatAck = true;
        this.deps.metrics.heartbeatAcksTotal.inc();
        break;
      case DiscordOp.DISPATCH:
        await this.handleDispatch(evt);
        break;
      case DiscordOp.HEARTBEAT:
        this.sendHeartbeat();
        break;
      case DiscordOp.RECONNECT:
        this.deps.logger.info('discord gateway requested RECONNECT');
        this.deps.transport.close(DiscordCloseCode.UNKNOWN_ERROR, 'server requested reconnect');
        break;
      case DiscordOp.INVALID_SESSION:
        await this.handleInvalidSession(evt);
        break;
      default:
        // Unknown op — ignore.
        break;
    }
  }

  private async handleHello(evt: DiscordGatewayEvent): Promise<void> {
    const hello = parseHelloEvent(evt);
    this.heartbeatIntervalMs = hello.d.heartbeat_interval;
    this.startHeartbeat();
    this.setState('IDENTIFYING');
    if (this.sessionId && this.lastSequence !== null && this.cfg.canResume) {
      this.sendResume();
      this.deps.metrics.resumesTotal.inc();
    } else {
      this.sendIdentify();
    }
  }

  private sendIdentify(): void {
    const payload = {
      op: DiscordOp.IDENTIFY,
      d: {
        token: this.cfg.botToken,
        intents: this.cfg.intents,
        properties: {
          os: 'linux',
          browser: 'jobradar',
          device: 'jobradar',
        },
      },
    };
    this.deps.transport.send(JSON.stringify(payload));
  }

  private sendResume(): void {
    const payload = {
      op: DiscordOp.RESUME,
      d: {
        token: this.cfg.botToken,
        session_id: this.sessionId,
        seq: this.lastSequence,
      },
    };
    this.deps.transport.send(JSON.stringify(payload));
  }

  private sendHeartbeat(): void {
    if (!this.deps.transport.isOpen()) return;
    const payload = {
      op: DiscordOp.HEARTBEAT,
      d: this.lastSequence,
    };
    this.deps.transport.send(JSON.stringify(payload));
    this.deps.metrics.heartbeatsTotal.inc();
    this.lastHeartbeatAck = false;
  }

  private startHeartbeat(): void {
    this.clearHeartbeat();
    if (!this.heartbeatIntervalMs || this.heartbeatIntervalMs <= 0) return;
    // Discord requires the first heartbeat after a jittered interval; we use
    // a fixed interval for simplicity and rely on ACK tracking for safety.
    this.heartbeatTimer = setInterval(() => {
      if (!this.lastHeartbeatAck) {
        // Missed ACK — server may be unresponsive; force a reconnect.
        this.deps.logger.warn('discord gateway missed HEARTBEAT_ACK — reconnecting');
        this.deps.metrics.reconnectsTotal.labels('missed_ack').inc();
        try {
          this.deps.transport.close(DiscordCloseCode.UNKNOWN_ERROR, 'missed heartbeat ack');
        } catch {
          // Ignore.
        }
        return;
      }
      this.sendHeartbeat();
    }, this.heartbeatIntervalMs);
  }

  private clearHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private resetIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.deps.logger.warn('discord gateway idle timeout — reconnecting');
      this.deps.metrics.reconnectsTotal.labels('idle_timeout').inc();
      try {
        this.deps.transport.close(DiscordCloseCode.UNKNOWN_ERROR, 'idle timeout');
      } catch {
        // Ignore.
      }
    }, this.cfg.idleTimeoutMs);
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private async handleDispatch(evt: DiscordGatewayEvent): Promise<void> {
    const dispatch = parseDispatchEvent(evt);
    if (dispatch.s !== null) {
      this.lastSequence = dispatch.s;
    }
    this.deps.metrics.dispatchesTotal.labels(dispatch.t).inc();
    const kind = classifyDispatch(dispatch.t);
    if (kind === 'READY') {
      const { sessionId, botUserId } = parseReadyData(dispatch.d);
      this.sessionId = sessionId;
      this.botUserId = botUserId;
      this.reconnectAttempt = 0;
      this.setState('RUNNING');
      this.deps.logger.info({ sessionId, botUserId }, 'discord gateway READY');
    } else if (kind === 'RESUMED') {
      this.reconnectAttempt = 0;
      this.setState('RUNNING');
      this.deps.logger.info('discord gateway RESUMED');
    } else if (this.dispatchHandler) {
      try {
        await this.dispatchHandler({ t: dispatch.t, s: dispatch.s, d: dispatch.d });
      } catch (err) {
        this.deps.logger.warn(
          { err: err instanceof Error ? err.message : String(err), t: dispatch.t },
          'discord dispatch handler failed',
        );
      }
    }
  }

  private async handleInvalidSession(evt: DiscordGatewayEvent): Promise<void> {
    // d is a boolean: true = resumable, false = not resumable.
    const resumable = evt.d === true;
    this.deps.logger.info({ resumable }, 'discord gateway INVALID_SESSION');
    if (!resumable) {
      this.sessionId = null;
      this.lastSequence = null;
    }
    // Close with a non-fatal code to trigger reconnect.
    this.deps.transport.close(DiscordCloseCode.INVALID_SEQ, 'invalid session');
  }

  private handleClose(code: number | undefined, reason: string): void {
    this.clearHeartbeat();
    this.clearIdleTimer();
    const info = classifyCloseCode(code);
    this.deps.metrics.gatewayErrorsTotal.labels(String(code ?? 'none')).inc();
    this.deps.logger.info(
      { code, reason, category: info.category, retryable: info.retryable },
      'discord gateway closed',
    );
    if (!info.retryable) {
      // Fatal: auth/intent/etc. Record and let the connect loop exit.
      if (
        info.category === 'AUTH_FAILED' ||
        info.category === 'DISALLOWED_INTENTS' ||
        info.category === 'INVALID_INTENTS' ||
        info.category === 'INVALID_TOKEN'
      ) {
        this.deps.metrics.authIntentFailuresTotal.labels(String(code)).inc();
      }
      this.recordError(new DiscordError(info));
      this.setState('FATAL');
    } else {
      // Transient: connect loop will reconnect with backoff.
      this.setState('RECONNECTING');
    }
    this.resolveSession();
  }

  private recordError(err: unknown): void {
    if (err instanceof DiscordError) {
      if (!err.retryable) {
        this.setState('FATAL');
      }
    }
  }

  private clearTimers(): void {
    this.clearHeartbeat();
    this.clearIdleTimer();
  }

  private setState(state: typeof this.state): void {
    this.state = state;
    // Map internal state to connector health state for the gauge.
    const healthState = this.mapToHealthState(state);
    setDiscordStateGauge(this.deps.metrics, healthState);
    // Notify the connector of state changes so it can sync its own health.
    this.stateChangeHandler?.(healthState);
  }

  private mapToHealthState(state: typeof this.state): string {
    switch (state) {
      case 'IDLE':
        return 'STARTING';
      case 'CONNECTING':
        return 'CONNECTING';
      case 'IDENTIFYING':
        return 'CONNECTING';
      case 'RUNNING':
        return 'RUNNING';
      case 'RECONNECTING':
        return 'RECONNECTING';
      case 'STOPPED':
        return 'STOPPED';
      case 'FATAL':
        return 'AUTH_REQUIRED';
      default:
        return 'FAILED';
    }
  }

  /** Exposed for tests. */
  getDebugState(): {
    sessionId: string | null;
    lastSequence: number | null;
    botUserId: string | null;
    state: string;
  } {
    return {
      sessionId: this.sessionId,
      lastSequence: this.lastSequence,
      botUserId: this.botUserId,
      state: this.state,
    };
  }
}

/**
 * Compute the intent bitmask for the configured Discord options.
 */
export function computeIntents(opts: {
  messageContentIntent: boolean;
  includeThreads: boolean;
}): number {
  // GUILD_MESSAGES covers MESSAGE_CREATE in guild channels.
  // GUILDS covers guild/channel metadata for allowlist resolution.
  // MESSAGE_CONTENT is privileged and required for full content.
  let intents = DiscordIntent.GUILDS | DiscordIntent.GUILD_MESSAGES;
  if (opts.messageContentIntent) {
    intents |= DiscordIntent.MESSAGE_CONTENT;
  }
  return intents;
}
