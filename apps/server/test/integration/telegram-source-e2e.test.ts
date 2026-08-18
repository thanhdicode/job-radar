import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import { createPool, OpportunityRepository, runMigrations } from '@job-radar/database';
import { ExactDedupEngine, SystemClock, type ProcessDeps } from '@job-radar/core';
import { createMetricsRegistry, createHotPathMetrics, createLogger } from '@job-radar/observability';
import type { TelegramSourceConfig } from '@job-radar/config';
import {
  createTelegramSourceRuntime,
  TELEGRAM_SOURCE_ID,
  type TelegramSourceRuntime,
} from '../../src/modules/connectors/telegram-source/index.js';
import { FakeNotifier } from '../../src/modules/telegram/fake-notifier.js';

const { Pool } = pg;
const DEFAULT_WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';
const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://jobradar:jobradar_dev@localhost:5432/jobradar';

let pool: pg.Pool;
let repo: OpportunityRepository;
let notifier: FakeNotifier;
const clock = new SystemClock();
const registry = createMetricsRegistry();
const metrics = createHotPathMetrics(registry);
const dedup = new ExactDedupEngine();
const logger = createLogger({ level: 'silent' });

const baseConfig: TelegramSourceConfig = {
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

function tgUpdate(chatId: number, messageId: number, text: string, opts: {
  chatType?: 'group' | 'supergroup' | 'channel' | 'private';
  username?: string;
  title?: string;
  isBot?: boolean;
  caption?: string;
} = {}): unknown {
  const chatType = opts.chatType ?? 'supergroup';
  const message = {
    message_id: messageId,
    date: Math.floor(Date.now() / 1000) - 60,
    chat: {
      id: chatId,
      type: chatType,
      title: opts.title ?? 'Freelancer VN',
      ...(opts.username ? { username: opts.username } : {}),
    },
    from: { id: 123456, is_bot: opts.isBot ?? false, first_name: 'Buyer', username: 'buyer' },
    ...(opts.caption ? { caption: opts.caption } : { text }),
  };
  if (chatType === 'channel') {
    return { update_id: messageId, channel_post: message };
  }
  return { update_id: messageId, message };
}

function buildRuntime(cfg: TelegramSourceConfig = baseConfig): TelegramSourceRuntime {
  const processDeps: ProcessDeps = {
    repo,
    dedup,
    notifier,
    clock,
    metrics,
    workspaceId: DEFAULT_WORKSPACE_ID,
  };
  return createTelegramSourceRuntime({
    config: cfg,
    process: processDeps,
    metricsRegistry: registry,
    logger,
    autostart: false,
  });
}

beforeAll(async () => {
  await runMigrations(DATABASE_URL);
  pool = new Pool({ connectionString: DATABASE_URL, application_name: 'job-radar-telegram-source-e2e' });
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

describe('TELEGRAM-SOURCE-E2E: vertical slice through real Phase 0 pipeline', () => {
  it('ingests a HOT supergroup message and alerts Telegram exactly once', async () => {
    const runtime = buildRuntime();
    await runtime.connector.start();
    runtime.connector.ingest(
      tgUpdate(-1001234567890, 100, 'Cần dev làm landing page, inbox báo giá. Cần gấp.'),
    );
    await runtime.connector.waitForIdle();

    expect(notifier.callCount).toBe(1);
    const call = notifier.calls[0]!;
    expect(call.intent.connectorType).toBe('telegram');
    expect(call.intent.sourceId).toBe(TELEGRAM_SOURCE_ID);
    expect(['HOT', 'CRITICAL']).toContain(call.intent.band);
    expect(call.intent.community?.name).toBe('Freelancer VN');

    const obsCount = await repo.countObservations(
      TELEGRAM_SOURCE_ID,
      'telegram:-1001234567890:100',
    );
    expect(obsCount).toBe(1);

    await runtime.stop('test');
  });

  it('ingests a HOT channel post and alerts', async () => {
    const runtime = buildRuntime();
    await runtime.connector.start();
    runtime.connector.ingest(
      tgUpdate(-1001234567890, 200, 'Cần freelancer làm website gấp, DM báo giá.', {
        chatType: 'channel',
        username: 'freelancervn',
        title: 'Freelancer VN',
      }),
    );
    await runtime.connector.waitForIdle();

    expect(notifier.callCount).toBe(1);
    const call = notifier.calls[0]!;
    expect(call.intent.community?.name).toBe('Freelancer VN');
    // OPEN POST button should have the safe permalink.
    const openButton = call.rendered.replyMarkup.inline_keyboard[0]!.find((b) => 'url' in b);
    expect(openButton).toBeDefined();
    if (openButton && 'url' in openButton) {
      expect(openButton.url).toBe('https://t.me/freelancervn/200');
    }

    await runtime.stop('test');
  });

  it('candidate-gated irrelevant messages do not produce database records or notifications', async () => {
    const runtime = buildRuntime();
    await runtime.connector.start();
    runtime.connector.ingest(tgUpdate(-1001234567890, 300, 'Khóa học lập trình miễn phí.'));
    await runtime.connector.waitForIdle();

    expect(notifier.callCount).toBe(0);
    const opportunities = await pool.query('SELECT id FROM opportunities');
    expect(opportunities.rowCount).toBe(0);

    await runtime.stop('test');
  });

  it('disallowed chat does not produce notifications', async () => {
    const runtime = buildRuntime();
    await runtime.connector.start();
    runtime.connector.ingest(tgUpdate(-1005555555555, 400, 'Cần dev làm web, inbox báo giá.'));
    await runtime.connector.waitForIdle();

    expect(notifier.callCount).toBe(0);

    await runtime.stop('test');
  });

  it('bot-authored messages are ignored by default', async () => {
    const runtime = buildRuntime();
    await runtime.connector.start();
    runtime.connector.ingest(
      tgUpdate(-1001234567890, 500, 'Cần dev làm web, inbox báo giá.', { isBot: true }),
    );
    await runtime.connector.waitForIdle();

    expect(notifier.callCount).toBe(0);

    await runtime.stop('test');
  });

  it('duplicate update produces exactly one observation and one notification', async () => {
    const runtime = buildRuntime();
    await runtime.connector.start();
    const update = tgUpdate(-1001234567890, 600, 'Cần dev làm landing page, inbox báo giá. Cần gấp.');
    runtime.connector.ingest(update);
    await runtime.connector.waitForIdle();
    runtime.connector.ingest(update);
    await runtime.connector.waitForIdle();

    expect(notifier.callCount).toBe(1);
    const obsCount = await repo.countObservations(
      TELEGRAM_SOURCE_ID,
      'telegram:-1001234567890:600',
    );
    expect(obsCount).toBe(1);

    await runtime.stop('test');
  });

  it('caption text from media messages is extracted', async () => {
    const runtime = buildRuntime();
    await runtime.connector.start();
    runtime.connector.ingest(
      tgUpdate(-1001234567890, 700, '', { caption: 'Cần dev làm landing page, inbox báo giá. Cần gấp.' }),
    );
    await runtime.connector.waitForIdle();

    expect(notifier.callCount).toBe(1);

    await runtime.stop('test');
  });

  it('shutdown does not hang', async () => {
    const runtime = buildRuntime();
    await runtime.connector.start();
    const stopPromise = runtime.stop('test');
    const result = await Promise.race([
      stopPromise.then(() => 'stopped'),
      new Promise<string>((r) => setTimeout(() => r('timeout'), 2000)),
    ]);
    expect(result).toBe('stopped');
    expect(runtime.connector.getState()).toBe('STOPPED');
  });

  it('health reports sourceId and state', async () => {
    const runtime = buildRuntime();
    await runtime.connector.start();
    const h = runtime.healthProvider.health();
    expect(h.sourceId).toBe(TELEGRAM_SOURCE_ID);
    expect(h.state).toBe('RUNNING');
    await runtime.stop('test');
  });
});
