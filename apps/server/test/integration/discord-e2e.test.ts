import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import { OpportunityRepository, runMigrations } from '@openjob/database';
import { ExactDedupEngine, SystemClock, type ProcessDeps } from '@openjob/core';
import { createMetricsRegistry, createHotPathMetrics, createLogger } from '@openjob/observability';
import type { DiscordConfig } from '@openjob/config';
import {
  createDiscordRuntime,
  DISCORD_SOURCE_ID,
  type DiscordRuntime,
} from '../../src/modules/connectors/discord/index.js';
import { FakeDiscordTransport } from '../../src/modules/connectors/discord/fake-discord-transport.js';
import { DiscordOp, DiscordCloseCode } from '../../src/modules/connectors/discord/discord-types.js';
import { FakeNotifier } from '../../src/modules/telegram/fake-notifier.js';

const { Pool } = pg;
const DEFAULT_WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';
const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://openjob:openjob_dev@localhost:55432/openjob';

let pool: pg.Pool;
let repo: OpportunityRepository;
let notifier: FakeNotifier;
const clock = new SystemClock();
const registry = createMetricsRegistry();
const metrics = createHotPathMetrics(registry);
const dedup = new ExactDedupEngine();
const logger = createLogger({ level: 'silent' });

const baseConfig: DiscordConfig = {
  enabled: true,
  botToken: 'valid-discord-bot-token',
  allowedGuilds: [
    {
      guildId: '111',
      name: 'VN Devs',
      enabled: true,
      channels: [{ channelId: '222', name: 'freelance-jobs', enabled: true }],
    },
  ],
  messageContentIntent: true,
  includeBotMessages: false,
  includeWebhookMessages: false,
  includeMessageUpdates: false,
  includeThreads: true,
  gatewayConnectTimeoutMs: 1000,
  gatewayIdleTimeoutMs: 5000,
  reconnectMinMs: 10,
  reconnectMaxMs: 50,
  maxEventBytes: 1024 * 1024,
  maxInflightMessages: 256,
};

function helloEvent(heartbeatIntervalMs = 10000): unknown {
  return { op: DiscordOp.HELLO, d: { heartbeat_interval: heartbeatIntervalMs } };
}

function readyEvent(): unknown {
  return {
    op: DiscordOp.DISPATCH,
    t: 'READY',
    s: 1,
    d: { v: 10, session_id: 'session-1', user: { id: 'bot-1', username: 'OpenJobBot' } },
  };
}

function messageCreate(messageId: string, content: string, opts: { guildId?: string; channelId?: string; isBot?: boolean; webhookId?: string; threadId?: string } = {}): unknown {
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
      ...(opts.threadId ? { thread: { id: opts.threadId, name: 'gigs' } } : {}),
    },
  };
}

function buildRuntime(cfg: DiscordConfig = baseConfig): { runtime: DiscordRuntime; transport: FakeDiscordTransport } {
  const transport = new FakeDiscordTransport();
  const processDeps: ProcessDeps = {
    repo,
    dedup,
    notifier,
    clock,
    metrics,
    workspaceId: DEFAULT_WORKSPACE_ID,
  };
  const runtime = createDiscordRuntime({
    config: cfg,
    process: processDeps,
    metricsRegistry: registry,
    logger,
    transport,
    autostart: false,
  });
  return { runtime, transport };
}

async function readyTheConnector(transport: FakeDiscordTransport, runtime: DiscordRuntime): Promise<void> {
  runtime.start();
  await new Promise((r) => setTimeout(r, 20));
  transport.serverSendJson(helloEvent());
  await new Promise((r) => setTimeout(r, 20));
  transport.serverSendJson(readyEvent());
  for (let i = 0; i < 10; i++) {
    if (runtime.connector.getState() === 'RUNNING') return;
    await new Promise((r) => setTimeout(r, 50));
  }
}

/**
 * Wait until the notifier has fired at least `expected` times.
 *
 * For assertions that wait for something to APPEAR. The pipeline crosses a
 * real database here, so a fixed delay tuned on a dev machine is not reliably
 * enough on a CI runner - this is what made the HOT-message test fail with
 * "expected +0 to be 1" on the first run that ever reached it. Returns as soon
 * as the count is reached; on timeout it returns anyway so the caller's own
 * expect() reports the real mismatch rather than a generic timeout.
 *
 * Deliberately not used for the toBe(0) cases below: absence cannot be polled
 * for, so those keep a fixed delay on purpose.
 */
async function waitForCallCount(expected: number, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (notifier.callCount >= expected) return;
    await new Promise((r) => setTimeout(r, 10));
  }
}

beforeAll(async () => {
  await runMigrations(DATABASE_URL);
  pool = new Pool({ connectionString: DATABASE_URL, application_name: 'openjob-discord-e2e' });
  repo = new OpportunityRepository(pool);
});

afterAll(async () => {
  if (pool) await pool.end();
});

beforeEach(async () => {
  notifier = new FakeNotifier();
  await pool.query('DELETE FROM notifications');
  await pool.query('DELETE FROM score_results');
  await pool.query('DELETE FROM feedback');
  await pool.query('DELETE FROM opportunity_status_events');
  await pool.query('DELETE FROM observations');
  await pool.query('DELETE FROM opportunities');
});

describe('DISCORD-E2E: vertical slice through real Phase 0 pipeline', () => {
  it('ingests a HOT message and alerts Telegram exactly once', async () => {
    const { runtime, transport } = buildRuntime();
    await readyTheConnector(transport, runtime);
    transport.serverSendJson(messageCreate('msg-001', 'Cần dev làm landing page, inbox báo giá. Cần gấp.'));
    await waitForCallCount(1);

    expect(notifier.callCount).toBe(1);
    const call = notifier.calls[0]!;
    expect(call.intent.connectorType).toBe('discord');
    expect(call.intent.sourceId).toBe(DISCORD_SOURCE_ID);
    expect(['HOT', 'CRITICAL']).toContain(call.intent.band);
    expect(call.intent.community?.name).toBe('VN Devs');

    const obsCount = await repo.countObservations(DISCORD_SOURCE_ID, 'discord:msg-001');
    expect(obsCount).toBe(1);

    await runtime.stop('test');
  });

  it('candidate-gated irrelevant messages do not produce database records or notifications', async () => {
    const { runtime, transport } = buildRuntime();
    await readyTheConnector(transport, runtime);
    transport.serverSendJson(messageCreate('msg-002', 'Khóa học lập trình miễn phí.'));
    await new Promise((r) => setTimeout(r, 100));

    expect(notifier.callCount).toBe(0);
    const opportunities = await pool.query('SELECT id FROM opportunities');
    expect(opportunities.rowCount).toBe(0);

    await runtime.stop('test');
  });

  it('disallowed guild does not produce notifications', async () => {
    const { runtime, transport } = buildRuntime();
    await readyTheConnector(transport, runtime);
    transport.serverSendJson(messageCreate('msg-003', 'Cần dev làm web', { guildId: '999' }));
    await new Promise((r) => setTimeout(r, 100));

    expect(notifier.callCount).toBe(0);

    await runtime.stop('test');
  });

  it('disallowed channel does not produce notifications', async () => {
    const { runtime, transport } = buildRuntime();
    await readyTheConnector(transport, runtime);
    transport.serverSendJson(messageCreate('msg-004', 'Cần dev làm web', { channelId: '999' }));
    await new Promise((r) => setTimeout(r, 100));

    expect(notifier.callCount).toBe(0);

    await runtime.stop('test');
  });

  it('bot-authored messages are ignored by default', async () => {
    const { runtime, transport } = buildRuntime();
    await readyTheConnector(transport, runtime);
    transport.serverSendJson(messageCreate('msg-005', 'Cần dev làm web', { isBot: true }));
    await new Promise((r) => setTimeout(r, 100));

    expect(notifier.callCount).toBe(0);

    await runtime.stop('test');
  });

  it('webhook-authored messages are ignored by default', async () => {
    const { runtime, transport } = buildRuntime();
    await readyTheConnector(transport, runtime);
    transport.serverSendJson(messageCreate('msg-006', 'Cần dev làm web', { webhookId: 'wh-1' }));
    await new Promise((r) => setTimeout(r, 100));

    expect(notifier.callCount).toBe(0);

    await runtime.stop('test');
  });

  it('duplicate message produces exactly one observation and one notification', async () => {
    const { runtime, transport } = buildRuntime();
    await readyTheConnector(transport, runtime);
    transport.serverSendJson(messageCreate('msg-007', 'Cần dev làm landing page, inbox báo giá. Cần gấp.'));
    await waitForCallCount(1);
    transport.serverSendJson(messageCreate('msg-007', 'Cần dev làm landing page, inbox báo giá. Cần gấp.'));
    // Fixed delay on purpose: this asserts the duplicate produces NO second
    // notification, and absence cannot be polled for.
    await new Promise((r) => setTimeout(r, 100));

    expect(notifier.callCount).toBe(1);
    const obsCount = await repo.countObservations(DISCORD_SOURCE_ID, 'discord:msg-007');
    expect(obsCount).toBe(1);

    await runtime.stop('test');
  });

  it('fatal auth failure transitions to AUTH_REQUIRED and stops reconnecting', async () => {
    const { runtime, transport } = buildRuntime();
    runtime.start();
    await new Promise((r) => setTimeout(r, 20));
    transport.serverSendJson(helloEvent());
    await new Promise((r) => setTimeout(r, 20));
    transport.serverClose(DiscordCloseCode.AUTHENTICATION_FAILED, 'bad token');
    await new Promise((r) => setTimeout(r, 50));

    expect(runtime.connector.getState()).toBe('AUTH_REQUIRED');
    // The client should not reconnect after a fatal auth failure.
    expect(runtime.connector.getClient().isFatal()).toBe(true);

    await runtime.stop('test');
  });

  it('fatal disallowed intents transitions to AUTH_REQUIRED', async () => {
    const { runtime, transport } = buildRuntime();
    runtime.start();
    await new Promise((r) => setTimeout(r, 20));
    transport.serverSendJson(helloEvent());
    await new Promise((r) => setTimeout(r, 20));
    transport.serverClose(DiscordCloseCode.DISALLOWED_INTENTS, 'no message content');
    await new Promise((r) => setTimeout(r, 50));

    expect(runtime.connector.getState()).toBe('AUTH_REQUIRED');

    await runtime.stop('test');
  });

  it('shutdown does not hang', async () => {
    const { runtime, transport } = buildRuntime();
    await readyTheConnector(transport, runtime);
    const stopPromise = runtime.stop('test');
    const result = await Promise.race([
      stopPromise.then(() => 'stopped'),
      new Promise<string>((r) => setTimeout(() => r('timeout'), 2000)),
    ]);
    expect(result).toBe('stopped');
    expect(runtime.connector.getState()).toBe('STOPPED');
  });

  it('health reports sourceId and state', async () => {
    const { runtime, transport } = buildRuntime();
    await readyTheConnector(transport, runtime);
    const h = runtime.healthProvider.health();
    expect(h.sourceId).toBe(DISCORD_SOURCE_ID);
    expect(h.state).toBe('RUNNING');
    await runtime.stop('test');
  });
});
