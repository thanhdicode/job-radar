import { performance } from 'node:perf_hooks';
import { ExactDedupEngine, SystemClock, type ProcessDeps } from '@job-radar/core';
import { createMetricsRegistry, createHotPathMetrics, createLogger } from '@job-radar/observability';
import type { TelegramSourceConfig, DiscordConfig } from '@job-radar/config';
import { InMemoryProcessRepo } from './modules/connectors/shared/in-memory-process-repo.js';
import { FakeNotifier } from './modules/telegram/fake-notifier.js';
import {
  createTelegramSourceRuntime,
} from './modules/connectors/telegram-source/index.js';
import {
  createDiscordRuntime,
} from './modules/connectors/discord/index.js';
import { FakeDiscordTransport } from './modules/connectors/discord/fake-discord-transport.js';
import { DiscordOp } from './modules/connectors/discord/discord-types.js';

const EVENT_COUNT = 5_000;

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[idx] ?? 0;
}

function eventText(i: number): string {
  if (i % 100 === 0) {
    return 'Cần dev làm landing page, inbox báo giá. Cần gấp.';
  }
  if (i % 67 === 0) {
    return 'Cần dev làm mobile app, inbox báo giá. Cần gấp.';
  }
  if (i % 41 === 0) {
    return 'Website này đẹp quá, mọi người tham khảo.';
  }
  return `Daily chatter ${i}: coffee, product news, tutorials, and unrelated social text.`;
}

function tgUpdate(messageId: number, text: string): unknown {
  return {
    update_id: messageId,
    message: {
      message_id: messageId,
      date: Math.floor(Date.now() / 1000) - 60,
      chat: { id: -1001234567890, type: 'supergroup', title: 'Freelancer VN' },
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

async function benchmarkTelegramSource(): Promise<void> {
  const registry = createMetricsRegistry();
  const metrics = createHotPathMetrics(registry);
  const notifier = new FakeNotifier();
  const repo = new InMemoryProcessRepo();
  const dedup = new ExactDedupEngine();
  const clock = new SystemClock();
  const logger = createLogger({ level: 'silent' });

  const processDeps: ProcessDeps = {
    repo,
    dedup,
    notifier,
    clock,
    metrics,
    workspaceId: '00000000-0000-0000-0000-000000000001',
  };

  const runtime = createTelegramSourceRuntime({
    config: telegramConfig,
    process: processDeps,
    metricsRegistry: registry,
    logger,
    autostart: false,
  });
  await runtime.connector.start();

  const latencies: number[] = [];
  const memStart = process.memoryUsage().heapUsed;
  const start = performance.now();

  for (let i = 0; i < EVENT_COUNT; i++) {
    const text = eventText(i);
    const t0 = performance.now();
    runtime.connector.ingest(tgUpdate(i + 1, text));
    await runtime.connector.waitForIdle();
    latencies.push(performance.now() - t0);
  }

  const elapsed = performance.now() - start;
  const memEnd = process.memoryUsage().heapUsed;

  console.log(JSON.stringify({
    benchmark: 'phase4-telegram-source',
    events: EVENT_COUNT,
    eventsPerSecond: Math.round((EVENT_COUNT / elapsed) * 1000),
    p50Ms: Number(percentile(latencies, 0.50).toFixed(4)),
    p95Ms: Number(percentile(latencies, 0.95).toFixed(4)),
    p99Ms: Number(percentile(latencies, 0.99).toFixed(4)),
    ingested: repo.records.length,
    notified: notifier.callCount,
    heapDeltaBytes: memEnd - memStart,
  }, null, 2));

  await runtime.stop('benchmark');
}

async function benchmarkDiscordSource(): Promise<void> {
  const registry = createMetricsRegistry();
  const metrics = createHotPathMetrics(registry);
  const notifier = new FakeNotifier();
  const repo = new InMemoryProcessRepo();
  const dedup = new ExactDedupEngine();
  const clock = new SystemClock();
  const logger = createLogger({ level: 'silent' });

  const processDeps: ProcessDeps = {
    repo,
    dedup,
    notifier,
    clock,
    metrics,
    workspaceId: '00000000-0000-0000-0000-000000000001',
  };

  const transport = new FakeDiscordTransport();
  const runtime = createDiscordRuntime({
    config: discordConfig,
    process: processDeps,
    metricsRegistry: registry,
    logger,
    transport,
    autostart: false,
  });
  runtime.start();
  await new Promise((r) => setTimeout(r, 20));
  transport.serverSendJson({ op: DiscordOp.HELLO, d: { heartbeat_interval: 10000 } });
  await new Promise((r) => setTimeout(r, 20));
  transport.serverSendJson({
    op: DiscordOp.DISPATCH,
    t: 'READY',
    s: 1,
    d: { v: 10, session_id: 'session-1', user: { id: 'bot-1', username: 'JobRadarBot' } },
  });
  for (let i = 0; i < 10; i++) {
    if (runtime.connector.getState() === 'RUNNING') break;
    await new Promise((r) => setTimeout(r, 50));
  }

  const latencies: number[] = [];
  const memStart = process.memoryUsage().heapUsed;
  const start = performance.now();

  for (let i = 0; i < EVENT_COUNT; i++) {
    const text = eventText(i);
    const t0 = performance.now();
    transport.serverSendJson(discordMessage(`msg-${i + 1}`, text));
    // Wait for processing with a short poll.
    await new Promise((r) => setTimeout(r, 0));
    latencies.push(performance.now() - t0);
  }
  // Allow final processing to settle.
  await new Promise((r) => setTimeout(r, 100));

  const elapsed = performance.now() - start;
  const memEnd = process.memoryUsage().heapUsed;

  console.log(JSON.stringify({
    benchmark: 'phase4-discord-source',
    events: EVENT_COUNT,
    eventsPerSecond: Math.round((EVENT_COUNT / elapsed) * 1000),
    p50Ms: Number(percentile(latencies, 0.50).toFixed(4)),
    p95Ms: Number(percentile(latencies, 0.95).toFixed(4)),
    p99Ms: Number(percentile(latencies, 0.99).toFixed(4)),
    ingested: repo.records.length,
    notified: notifier.callCount,
    heapDeltaBytes: memEnd - memStart,
  }, null, 2));

  await runtime.stop('benchmark');
}

async function main(): Promise<void> {
  console.error('Running Phase 4 Telegram source benchmark...');
  await benchmarkTelegramSource();
  console.error('Running Phase 4 Discord source benchmark...');
  await benchmarkDiscordSource();
}

main().catch((err) => {
  console.error('benchmark failed:', err);
  process.exit(1);
});
