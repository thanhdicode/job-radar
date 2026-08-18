import { describe, expect, it, beforeEach } from 'vitest';
import { ExactDedupEngine, SystemClock, type ProcessDeps } from '@job-radar/core';
import { createMetricsRegistry, createHotPathMetrics, createLogger } from '@job-radar/observability';
import type { TelegramSourceConfig } from '@job-radar/config';
import { FakeNotifier } from '../../telegram/fake-notifier.js';
import { InMemoryProcessRepo } from '../shared/in-memory-process-repo.js';
import { createTelegramSourceMetrics } from './telegram-source-metrics.js';
import { TelegramSourceConnector } from './telegram-source-connector.js';

const SOURCE_ID = '00000000-0000-0000-0000-000000000034';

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

function makeConnector(cfg: TelegramSourceConfig = baseConfig) {
  const registry = createMetricsRegistry();
  const metrics = createTelegramSourceMetrics(registry);
  const notifier = new FakeNotifier();
  const repo = new InMemoryProcessRepo();
  const processDeps: ProcessDeps = {
    repo,
    dedup: new ExactDedupEngine(),
    notifier,
    clock: new SystemClock(),
    metrics: createHotPathMetrics(registry),
    workspaceId: '00000000-0000-0000-0000-000000000001',
  };
  const connector = new TelegramSourceConnector(
    { sourceId: SOURCE_ID, config: cfg },
    { metrics, process: processDeps, logger: createLogger({ level: 'silent' }) },
  );
  return { connector, metrics, notifier, repo, processDeps };
}

function tgUpdate(chatId: number, messageId: number, text: string, opts: {
  chatType?: 'group' | 'supergroup' | 'channel' | 'private';
  username?: string;
  title?: string;
  isBot?: boolean;
  isEdit?: boolean;
  fromId?: number;
} = {}): unknown {
  const chatType = opts.chatType ?? 'supergroup';
  const isEdit = opts.isEdit ?? false;
  const message = {
    message_id: messageId,
    date: Math.floor(Date.now() / 1000) - 60,
    chat: {
      id: chatId,
      type: chatType,
      ...(opts.title ? { title: opts.title } : {}),
      ...(opts.username ? { username: opts.username } : {}),
    },
    from: {
      id: opts.fromId ?? 123456,
      is_bot: opts.isBot ?? false,
      first_name: 'Buyer',
      username: 'buyer',
    },
    text,
  };
  if (isEdit) {
    return { update_id: 1, edited_message: message };
  }
  if (chatType === 'channel') {
    return { update_id: 1, channel_post: message };
  }
  return { update_id: 1, message };
}

describe('TelegramSourceConnector', () => {
  let env: ReturnType<typeof makeConnector>;
  beforeEach(() => {
    env = makeConnector();
  });

  it('starts in RUNNING state', async () => {
    expect(env.connector.getState()).toBe('STARTING');
    await env.connector.start();
    expect(env.connector.getState()).toBe('RUNNING');
  });

  it('ingests a hot supergroup message and alerts', async () => {
    await env.connector.start();
    env.connector.ingest(
      tgUpdate(-1001234567890, 100, 'Cần dev làm landing page, inbox báo giá. Cần gấp.'),
    );
    await env.connector.waitForIdle();
    expect(env.notifier.callCount).toBe(1);
    expect(env.notifier.calls[0]!.intent.connectorType).toBe('telegram');
    expect(env.notifier.calls[0]!.intent.sourceId).toBe(SOURCE_ID);
  });

  it('drops messages from non-allowlisted chats', async () => {
    await env.connector.start();
    env.connector.ingest(tgUpdate(-1005555555555, 200, 'Cần dev làm web, inbox báo giá.'));
    await env.connector.waitForIdle();
    expect(env.notifier.callCount).toBe(0);
  });

  it('drops bot-authored messages by default', async () => {
    await env.connector.start();
    env.connector.ingest(
      tgUpdate(-1001234567890, 201, 'Cần dev làm web, inbox báo giá.', { isBot: true }),
    );
    await env.connector.waitForIdle();
    expect(env.notifier.callCount).toBe(0);
  });

  it('drops candidate-gated irrelevant messages', async () => {
    await env.connector.start();
    env.connector.ingest(tgUpdate(-1001234567890, 202, 'Khóa học lập trình miễn phí.'));
    await env.connector.waitForIdle();
    expect(env.notifier.callCount).toBe(0);
  });

  it('drops empty messages', async () => {
    await env.connector.start();
    env.connector.ingest(tgUpdate(-1001234567890, 203, ''));
    await env.connector.waitForIdle();
    expect(env.notifier.callCount).toBe(0);
  });

  it('handles channel_post updates', async () => {
    await env.connector.start();
    env.connector.ingest(
      tgUpdate(-1001234567890, 300, 'Cần freelancer làm website, DM báo giá.', {
        chatType: 'channel',
        username: 'freelancervn',
        title: 'Freelancer VN',
      }),
    );
    await env.connector.waitForIdle();
    expect(env.notifier.callCount).toBe(1);
    const call = env.notifier.calls[0]!;
    expect(call.intent.community?.name).toBe('Freelancer VN');
  });

  it('handles caption text from media messages', async () => {
    await env.connector.start();
    const update = {
      update_id: 1,
      message: {
        message_id: 400,
        date: Math.floor(Date.now() / 1000) - 60,
        chat: { id: -1001234567890, type: 'supergroup', title: 'Freelancer VN' },
        from: { id: 123456, is_bot: false, first_name: 'Buyer' },
        caption: 'Cần dev làm app, inbox báo giá.',
      },
    };
    env.connector.ingest(update);
    await env.connector.waitForIdle();
    expect(env.notifier.callCount).toBe(1);
  });

  it('ignores callback_query updates', async () => {
    await env.connector.start();
    env.connector.ingest({ update_id: 1, callback_query: { id: 'cb1', data: 'noop|op-1' } });
    await env.connector.waitForIdle();
    expect(env.notifier.callCount).toBe(0);
  });

  it('rejects malformed updates without crashing', async () => {
    await env.connector.start();
    env.connector.ingest({ update_id: 1, message: 'not an object' });
    env.connector.ingest({ update_id: 2, message: { message_id: 'bad', date: 'bad' } });
    await env.connector.waitForIdle();
    expect(env.notifier.callCount).toBe(0);
    expect(env.connector.getState()).toBe('RUNNING');
  });

  it('duplicate update produces one alert', async () => {
    await env.connector.start();
    const update = tgUpdate(-1001234567890, 500, 'Cần dev làm web, inbox báo giá. Cần gấp.');
    env.connector.ingest(update);
    await env.connector.waitForIdle();
    env.connector.ingest(update);
    await env.connector.waitForIdle();
    expect(env.notifier.callCount).toBe(1);
  });

  it('stop transitions to STOPPED', async () => {
    await env.connector.start();
    await env.connector.stop('test');
    expect(env.connector.getState()).toBe('STOPPED');
  });

  it('ignores updates after stop', async () => {
    await env.connector.start();
    await env.connector.stop('test');
    env.connector.ingest(tgUpdate(-1001234567890, 600, 'Cần dev làm web, inbox báo giá.'));
    await env.connector.waitForIdle();
    expect(env.notifier.callCount).toBe(0);
  });
});
