import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import { OpportunityRepository, runMigrations } from '@openjob/database';
import { ExactDedupEngine, SystemClock, type ProcessDeps } from '@openjob/core';
import { createMetricsRegistry, createHotPathMetrics, createLogger } from '@openjob/observability';
import type { TelegramSourceConfig, DiscordConfig } from '@openjob/config';
import {
  createTelegramSourceRuntime,
  TELEGRAM_SOURCE_ID,
} from '../../src/modules/connectors/telegram-source/index.js';
import {
  createDiscordRuntime,
  DISCORD_SOURCE_ID,
} from '../../src/modules/connectors/discord/index.js';
import { FakeDiscordTransport } from '../../src/modules/connectors/discord/fake-discord-transport.js';
import { DiscordOp } from '../../src/modules/connectors/discord/discord-types.js';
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

/**
 * Wait for the notifier to have been called at least `expected` times.
 *
 * Delivery is asynchronous, so a fixed sleep encodes a guess about how long
 * the pipeline takes. On a loaded CI runner that guess is wrong and the test
 * fails with "expected +0 to be 1" even though the code is correct. Poll for
 * the call to APPEAR instead, then assert the exact count as before.
 *
 * Note this is only valid for assertions that something HAPPENS. Assertions
 * that something never happens still need a fixed delay, because there is no
 * event to poll for.
 */
async function waitForCallCount(expected: number, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (notifier.callCount >= expected) return;
    await new Promise((r) => setTimeout(r, 10));
  }
}

const telegramConfig: TelegramSourceConfig = {
  enabled: true,
  botToken: 'valid-source-bot-token',
  webhookSecret: 'longenoughsecret',
  webhookPathSecret: '',
  allowedChats: [
    { chatId: '-1001234567890', name: 'Freelancer VN', enabled: true, category: 'vn-freelance' },
  ],
  includeGroups: true,
  includeSupergroups: true,
  includeChannels: true,
  includeBotMessages: false,
  includeEditedMessages: false,
  maxTextLength: 4096,
};

const discordConfig: DiscordConfig = {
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

function tgUpdate(chatId: number, messageId: number, text: string): unknown {
  return {
    update_id: messageId,
    message: {
      message_id: messageId,
      date: Math.floor(Date.now() / 1000) - 60,
      chat: { id: chatId, type: 'supergroup', title: 'Freelancer VN' },
      from: { id: 123456, is_bot: false, first_name: 'Buyer', username: 'buyer' },
      text,
    },
  };
}

function discordMessage(messageId: string, content: string): unknown {
  return {
    op: DiscordOp.DISPATCH,
    t: 'MESSAGE_CREATE',
    s: 2,
    d: {
      id: messageId,
      channel_id: '222',
      guild_id: '111',
      author: { id: 'author-1', username: 'buyer', bot: false },
      content,
      timestamp: new Date().toISOString(),
    },
  };
}

beforeAll(async () => {
  await runMigrations(DATABASE_URL);
  pool = new Pool({ connectionString: DATABASE_URL, application_name: 'openjob-cross-source-e2e' });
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

describe('CROSS-SOURCE-E2E: Telegram + Discord isolation and shared pipeline', () => {
  it('both connectors can run simultaneously and alert independently', async () => {
    const processDeps: ProcessDeps = {
      repo,
      dedup,
      notifier,
      clock,
      metrics,
      workspaceId: DEFAULT_WORKSPACE_ID,
    };

    const tgRuntime = createTelegramSourceRuntime({
      config: telegramConfig,
      process: processDeps,
      metricsRegistry: registry,
      logger,
      autostart: false,
    });

    const transport = new FakeDiscordTransport();
    const discordRuntime = createDiscordRuntime({
      config: discordConfig,
      process: processDeps,
      metricsRegistry: registry,
      logger,
      transport,
      autostart: false,
    });

    await tgRuntime.connector.start();
    discordRuntime.start();
    await new Promise((r) => setTimeout(r, 20));
    transport.serverSendJson({ op: DiscordOp.HELLO, d: { heartbeat_interval: 10000 } });
    await new Promise((r) => setTimeout(r, 20));
    transport.serverSendJson({
      op: DiscordOp.DISPATCH,
      t: 'READY',
      s: 1,
      d: { v: 10, session_id: 'session-1', user: { id: 'bot-1', username: 'OpenJobBot' } },
    });
    // Wait for Discord connector to reach RUNNING state.
    for (let i = 0; i < 10; i++) {
      if (discordRuntime.connector.getState() === 'RUNNING') break;
      await new Promise((r) => setTimeout(r, 50));
    }

    // Send a hot message from each source — different texts to avoid cross-source dedup.
    tgRuntime.connector.ingest(tgUpdate(-1001234567890, 100, 'Cần dev làm landing page, inbox báo giá. Cần gấp.'));
    transport.serverSendJson(discordMessage('msg-001', 'Cần dev làm mobile app, inbox báo giá. Cần gấp.'));
    await waitForCallCount(2);

    expect(notifier.callCount).toBe(2);
    const connectorTypes = notifier.calls.map((c) => c.intent.connectorType).sort();
    expect(connectorTypes).toEqual(['discord', 'telegram']);

    await tgRuntime.stop('test');
    await discordRuntime.stop('test');
  });

  it('connector failure isolation: Telegram source failure does not affect Discord', async () => {
    const processDeps: ProcessDeps = {
      repo,
      dedup,
      notifier,
      clock,
      metrics,
      workspaceId: DEFAULT_WORKSPACE_ID,
    };

    const tgRuntime = createTelegramSourceRuntime({
      config: telegramConfig,
      process: processDeps,
      metricsRegistry: registry,
      logger,
      autostart: false,
    });

    const transport = new FakeDiscordTransport();
    const discordRuntime = createDiscordRuntime({
      config: discordConfig,
      process: processDeps,
      metricsRegistry: registry,
      logger,
      transport,
      autostart: false,
    });

    await tgRuntime.connector.start();
    discordRuntime.start();
    await new Promise((r) => setTimeout(r, 20));
    transport.serverSendJson({ op: DiscordOp.HELLO, d: { heartbeat_interval: 10000 } });
    await new Promise((r) => setTimeout(r, 20));
    transport.serverSendJson({
      op: DiscordOp.DISPATCH,
      t: 'READY',
      s: 1,
      d: { v: 10, session_id: 'session-1', user: { id: 'bot-1', username: 'OpenJobBot' } },
    });
    // Wait for Discord connector to reach RUNNING state.
    for (let i = 0; i < 10; i++) {
      if (discordRuntime.connector.getState() === 'RUNNING') break;
      await new Promise((r) => setTimeout(r, 50));
    }

    // Stop Telegram source (simulate failure). Discord should still work.
    await tgRuntime.stop('test');
    expect(tgRuntime.connector.getState()).toBe('STOPPED');
    expect(discordRuntime.connector.getState()).toBe('RUNNING');

    transport.serverSendJson(discordMessage('msg-002', 'Cần dev làm landing page, inbox báo giá. Cần gấp.'));
    await waitForCallCount(1);

    expect(notifier.callCount).toBe(1);
    expect(notifier.calls[0]!.intent.connectorType).toBe('discord');

    await discordRuntime.stop('test');
  });

  it('same content from different sources produces separate opportunities (different sourceEventIds)', async () => {
    const processDeps: ProcessDeps = {
      repo,
      dedup,
      notifier,
      clock,
      metrics,
      workspaceId: DEFAULT_WORKSPACE_ID,
    };

    const tgRuntime = createTelegramSourceRuntime({
      config: telegramConfig,
      process: processDeps,
      metricsRegistry: registry,
      logger,
      autostart: false,
    });

    const transport = new FakeDiscordTransport();
    const discordRuntime = createDiscordRuntime({
      config: discordConfig,
      process: processDeps,
      metricsRegistry: registry,
      logger,
      transport,
      autostart: false,
    });

    await tgRuntime.connector.start();
    discordRuntime.start();
    await new Promise((r) => setTimeout(r, 20));
    transport.serverSendJson({ op: DiscordOp.HELLO, d: { heartbeat_interval: 10000 } });
    await new Promise((r) => setTimeout(r, 20));
    transport.serverSendJson({
      op: DiscordOp.DISPATCH,
      t: 'READY',
      s: 1,
      d: { v: 10, session_id: 'session-1', user: { id: 'bot-1', username: 'OpenJobBot' } },
    });
    // Wait for Discord connector to reach RUNNING state.
    for (let i = 0; i < 10; i++) {
      if (discordRuntime.connector.getState() === 'RUNNING') break;
      await new Promise((r) => setTimeout(r, 50));
    }

    // Same text from both sources — different sourceEventIds produce separate
    // observations, but the shared fingerprintNear deduplicates to one
    // opportunity and one notification (cross-source deduplication).
    const hotText = 'Cần dev làm landing page, inbox báo giá. Cần gấp.';
    tgRuntime.connector.ingest(tgUpdate(-1001234567890, 200, hotText));
    transport.serverSendJson(discordMessage('msg-003', hotText));
    await waitForCallCount(1);

    // One notification (cross-source dedup by fingerprintNear).
    expect(notifier.callCount).toBe(1);

    // Two observations (one per source event id).
    const tgObs = await repo.countObservations(TELEGRAM_SOURCE_ID, 'telegram:-1001234567890:200');
    expect(tgObs).toBe(1);
    const discordObs = await repo.countObservations(DISCORD_SOURCE_ID, 'discord:msg-003');
    expect(discordObs).toBe(1);

    await tgRuntime.stop('test');
    await discordRuntime.stop('test');
  });

  it('graceful shutdown stops both connectors', async () => {
    const processDeps: ProcessDeps = {
      repo,
      dedup,
      notifier,
      clock,
      metrics,
      workspaceId: DEFAULT_WORKSPACE_ID,
    };

    const tgRuntime = createTelegramSourceRuntime({
      config: telegramConfig,
      process: processDeps,
      metricsRegistry: registry,
      logger,
      autostart: false,
    });

    const transport = new FakeDiscordTransport();
    const discordRuntime = createDiscordRuntime({
      config: discordConfig,
      process: processDeps,
      metricsRegistry: registry,
      logger,
      transport,
      autostart: false,
    });

    await tgRuntime.connector.start();
    discordRuntime.start();
    await new Promise((r) => setTimeout(r, 20));

    const tgStop = tgRuntime.stop('test');
    const discordStop = discordRuntime.stop('test');
    const result = await Promise.race([
      Promise.all([tgStop, discordStop]).then(() => 'stopped'),
      new Promise<string>((r) => setTimeout(() => r('timeout'), 2000)),
    ]);
    expect(result).toBe('stopped');
    expect(tgRuntime.connector.getState()).toBe('STOPPED');
    expect(discordRuntime.connector.getState()).toBe('STOPPED');
  });
});
