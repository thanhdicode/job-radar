import { describe, expect, it } from 'vitest';
import type { TelegramSourceConfig } from '@job-radar/config';
import {
  admitTelegramMessage,
  telegramPermalink,
  telegramSourceEventId,
} from './telegram-source-allowlist.js';

const baseConfig: TelegramSourceConfig = {
  enabled: true,
  botToken: 'valid-source-bot-token',
  webhookSecret: 'longenoughsecret',
  webhookPathSecret: '',
  allowedChats: [
    { chatId: '-1001234567890', name: 'Freelancer VN', enabled: true, category: 'vn-freelance' },
    { chatId: '-1009876543210', name: 'Disabled Chat', enabled: false },
  ],
  includeGroups: true,
  includeSupergroups: true,
  includeChannels: true,
  includeBotMessages: false,
  includeEditedMessages: false,
  maxTextLength: 4096,
};

describe('Telegram source allowlist', () => {
  it('admits allowlisted supergroup message', () => {
    const r = admitTelegramMessage(baseConfig, -1001234567890, 'supergroup', 'Cần dev làm web', false, false);
    expect(r.admitted).toBe(true);
    expect(r.reason).toBe('admitted');
    expect(r.chat?.name).toBe('Freelancer VN');
  });

  it('denies non-allowlisted chat', () => {
    const r = admitTelegramMessage(baseConfig, -1005555555555, 'supergroup', 'Cần dev', false, false);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('chat_not_allowed');
  });

  it('denies disabled allowlist entry', () => {
    const r = admitTelegramMessage(baseConfig, -1009876543210, 'supergroup', 'Cần dev', false, false);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('chat_not_allowed');
  });

  it('denies private chats', () => {
    const r = admitTelegramMessage(baseConfig, 12345, 'private', 'Cần dev', false, false);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('chat_type_disabled');
  });

  it('denies groups when includeGroups=false', () => {
    const cfg = { ...baseConfig, includeGroups: false };
    const r = admitTelegramMessage(cfg, -1001234567890, 'group', 'Cần dev', false, false);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('chat_type_disabled');
  });

  it('denies channels when includeChannels=false', () => {
    const cfg = { ...baseConfig, includeChannels: false };
    const r = admitTelegramMessage(cfg, -1001234567890, 'channel', 'Cần dev', false, false);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('chat_type_disabled');
  });

  it('denies bot-authored messages by default', () => {
    const r = admitTelegramMessage(baseConfig, -1001234567890, 'supergroup', 'Cần dev', true, false);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('bot_author_ignored');
  });

  it('admits bot-authored messages when includeBotMessages=true', () => {
    const cfg = { ...baseConfig, includeBotMessages: true };
    const r = admitTelegramMessage(cfg, -1001234567890, 'supergroup', 'Cần dev', true, false);
    expect(r.admitted).toBe(true);
  });

  it('denies edited messages by default', () => {
    const r = admitTelegramMessage(baseConfig, -1001234567890, 'supergroup', 'Cần dev', false, true);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('edit_ignored');
  });

  it('admits edited messages when includeEditedMessages=true', () => {
    const cfg = { ...baseConfig, includeEditedMessages: true };
    const r = admitTelegramMessage(cfg, -1001234567890, 'supergroup', 'Cần dev', false, true);
    expect(r.admitted).toBe(true);
  });

  it('denies empty messages', () => {
    const r = admitTelegramMessage(baseConfig, -1001234567890, 'supergroup', '', false, false);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('empty_message');
  });

  it('denies oversized text', () => {
    const cfg = { ...baseConfig, maxTextLength: 10 };
    const r = admitTelegramMessage(cfg, -1001234567890, 'supergroup', 'x'.repeat(11), false, false);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('text_too_long');
  });
});

describe('telegramSourceEventId', () => {
  it('combines chatId and messageId', () => {
    expect(telegramSourceEventId(-1001234567890, 48291)).toBe('telegram:-1001234567890:48291');
  });
});

describe('telegramPermalink', () => {
  it('builds safe permalink for valid username', () => {
    expect(telegramPermalink('freelancervn', 48291)).toBe('https://t.me/freelancervn/48291');
  });

  it('returns null for missing username', () => {
    expect(telegramPermalink(undefined, 48291)).toBeNull();
  });

  it('returns null for invalid username', () => {
    expect(telegramPermalink('bad/name', 48291)).toBeNull();
    expect(telegramPermalink('ab', 48291)).toBeNull();
    expect(telegramPermalink('1invalid', 48291)).toBeNull();
  });
});
