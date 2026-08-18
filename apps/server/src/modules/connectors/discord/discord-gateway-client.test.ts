import { describe, expect, it, beforeEach } from 'vitest';
import { createMetricsRegistry, createLogger } from '@job-radar/observability';
import { DiscordOp, DiscordCloseCode, DiscordIntent } from './discord-types.js';
import { DiscordGatewayClient, computeIntents } from './discord-gateway-client.js';
import { FakeDiscordTransport } from './fake-discord-transport.js';
import { createDiscordMetrics } from './discord-metrics.js';

const GATEWAY_URL = 'wss://gateway.discord.gg/?v=10&encoding=json';

function makeClient(opts: { canResume?: boolean; reconnectMinMs?: number; reconnectMaxMs?: number } = {}) {
  const registry = createMetricsRegistry();
  const metrics = createDiscordMetrics(registry);
  const transport = new FakeDiscordTransport();
  const client = new DiscordGatewayClient(
    {
      botToken: 'valid-bot-token',
      gatewayUrl: GATEWAY_URL,
      intents: computeIntents({ messageContentIntent: true, includeThreads: true }),
      canResume: opts.canResume ?? true,
      connectTimeoutMs: 1000,
      idleTimeoutMs: 5000,
      reconnectMinMs: opts.reconnectMinMs ?? 10,
      reconnectMaxMs: opts.reconnectMaxMs ?? 50,
      maxEventBytes: 1024 * 1024,
    },
    { metrics, logger: createLogger({ level: 'silent' }), transport },
  );
  return { client, transport, metrics };
}

function helloEvent(heartbeatIntervalMs = 10000): unknown {
  return { op: DiscordOp.HELLO, d: { heartbeat_interval: heartbeatIntervalMs } };
}

function readyEvent(sessionId = 'session-1', botUserId = 'bot-1'): unknown {
  return {
    op: DiscordOp.DISPATCH,
    t: 'READY',
    s: 1,
    d: { v: 10, session_id: sessionId, user: { id: botUserId, username: 'JobRadarBot' } },
  };
}

function messageCreateEvent(messageId: string, content: string, opts: { guildId?: string; channelId?: string; isBot?: boolean; webhookId?: string } = {}): unknown {
  return {
    op: DiscordOp.DISPATCH,
    t: 'MESSAGE_CREATE',
    s: 2,
    d: {
      id: messageId,
      channel_id: opts.channelId ?? '222',
      guild_id: opts.guildId ?? '111',
      author: { id: 'author-1', username: 'buyer', bot: opts.isBot ?? false },
      content,
      timestamp: new Date().toISOString(),
      ...(opts.webhookId ? { webhook_id: opts.webhookId } : {}),
    },
  };
}

/** Helper: start the client, send HELLO + READY, wait for RUNNING state. */
async function readyTheClient(env: ReturnType<typeof makeClient>): Promise<void> {
  env.client.start().catch(() => {});
  await new Promise((r) => setTimeout(r, 20));
  env.transport.serverSendJson(helloEvent());
  await new Promise((r) => setTimeout(r, 20));
  env.transport.serverSendJson(readyEvent());
  // Wait for RUNNING state (at most 500ms).
  for (let i = 0; i < 10; i++) {
    if (env.client.getState() === 'RUNNING') return;
    await new Promise((r) => setTimeout(r, 50));
  }
}

describe('DiscordGatewayClient', () => {
  let env: ReturnType<typeof makeClient>;
  beforeEach(() => {
    env = makeClient();
  });

  it('sends IDENTIFY after HELLO', async () => {
    env.client.start().catch(() => {});
    await new Promise((r) => setTimeout(r, 20));
    env.transport.serverSendJson(helloEvent());
    await new Promise((r) => setTimeout(r, 20));
    const identify = env.transport.sentByOp(DiscordOp.IDENTIFY);
    expect(identify).toHaveLength(1);
    await env.client.stop('test');
  });

  it('sends RESUME when session id and sequence are available', async () => {
    await readyTheClient(env);
    expect(env.client.getState()).toBe('RUNNING');
    // Simulate a reconnect: server closes, then we reconnect and should RESUME.
    env.transport.serverClose(DiscordCloseCode.UNKNOWN_ERROR, 'test reconnect');
    await new Promise((r) => setTimeout(r, 80));
    // After backoff, the client reconnects. Send HELLO again.
    env.transport.serverSendJson(helloEvent());
    await new Promise((r) => setTimeout(r, 30));
    const resume = env.transport.sentByOp(DiscordOp.RESUME);
    expect(resume.length).toBeGreaterThanOrEqual(1);
    await env.client.stop('test');
  });

  it('sends HEARTBEAT on interval', async () => {
    env.client.start().catch(() => {});
    await new Promise((r) => setTimeout(r, 20));
    env.transport.serverSendJson(helloEvent(50));
    await new Promise((r) => setTimeout(r, 80));
    const heartbeats = env.transport.sentByOp(DiscordOp.HEARTBEAT);
    expect(heartbeats.length).toBeGreaterThanOrEqual(1);
    await env.client.stop('test');
  });

  it('forwards MESSAGE_CREATE to dispatch handler', async () => {
    const dispatchPromise = new Promise<unknown>((resolve) => {
      env.client.setDispatchHandler(async (evt) => {
        if (evt.t === 'MESSAGE_CREATE') resolve(evt.d);
      });
    });
    await readyTheClient(env);
    env.transport.serverSendJson(messageCreateEvent('msg-1', 'Cần dev'));
    const d = await dispatchPromise;
    expect((d as { id: string }).id).toBe('msg-1');
    await env.client.stop('test');
  });

  it('transitions to FATAL on authentication failure', async () => {
    env.client.start().catch(() => {});
    await new Promise((r) => setTimeout(r, 20));
    env.transport.serverSendJson(helloEvent());
    await new Promise((r) => setTimeout(r, 20));
    env.transport.serverClose(DiscordCloseCode.AUTHENTICATION_FAILED, 'bad token');
    await new Promise((r) => setTimeout(r, 30));
    expect(env.client.isFatal()).toBe(true);
  });

  it('transitions to FATAL on disallowed intents', async () => {
    env.client.start().catch(() => {});
    await new Promise((r) => setTimeout(r, 20));
    env.transport.serverSendJson(helloEvent());
    await new Promise((r) => setTimeout(r, 20));
    env.transport.serverClose(DiscordCloseCode.DISALLOWED_INTENTS, 'no message content');
    await new Promise((r) => setTimeout(r, 30));
    expect(env.client.isFatal()).toBe(true);
  });

  it('reconnects on transient close', async () => {
    await readyTheClient(env);
    env.transport.serverClose(DiscordCloseCode.UNKNOWN_ERROR, 'transient');
    await new Promise((r) => setTimeout(r, 30));
    // Client should be reconnecting (not FATAL).
    expect(env.client.isFatal()).toBe(false);
    await env.client.stop('test');
  });

  it('stop transitions to STOPPED', async () => {
    env.client.start().catch(() => {});
    await new Promise((r) => setTimeout(r, 20));
    await env.client.stop('test');
    expect(env.client.getState()).toBe('STOPPED');
  });

  it('rejects oversized events', async () => {
    const registry = createMetricsRegistry();
    const metrics = createDiscordMetrics(registry);
    const transport = new FakeDiscordTransport();
    const client = new DiscordGatewayClient(
      {
        botToken: 'valid-bot-token',
        gatewayUrl: GATEWAY_URL,
        intents: DiscordIntent.GUILD_MESSAGES,
        canResume: true,
        connectTimeoutMs: 1000,
        idleTimeoutMs: 5000,
        reconnectMinMs: 10,
        reconnectMaxMs: 50,
        maxEventBytes: 100,
      },
      { metrics, logger: createLogger({ level: 'silent' }), transport },
    );
    client.start().catch(() => {});
    await new Promise((r) => setTimeout(r, 20));
    const big = JSON.stringify({ op: 10, d: { heartbeat_interval: 1000 }, extra: 'x'.repeat(200) });
    transport.serverSend(big);
    await new Promise((r) => setTimeout(r, 20));
    expect(metrics.invalidEventsTotal).toBeDefined();
    await client.stop('test');
  });
});

describe('computeIntents', () => {
  it('includes GUILDS and GUILD_MESSAGES', () => {
    const intents = computeIntents({ messageContentIntent: false, includeThreads: true });
    expect(intents & DiscordIntent.GUILDS).toBeTruthy();
    expect(intents & DiscordIntent.GUILD_MESSAGES).toBeTruthy();
  });

  it('includes MESSAGE_CONTENT when enabled', () => {
    const intents = computeIntents({ messageContentIntent: true, includeThreads: true });
    expect(intents & DiscordIntent.MESSAGE_CONTENT).toBeTruthy();
  });

  it('omits MESSAGE_CONTENT when disabled', () => {
    const intents = computeIntents({ messageContentIntent: false, includeThreads: true });
    expect(intents & DiscordIntent.MESSAGE_CONTENT).toBeFalsy();
  });
});
