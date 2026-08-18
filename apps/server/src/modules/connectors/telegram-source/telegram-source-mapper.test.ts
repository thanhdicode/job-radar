import { describe, expect, it } from 'vitest';
import { mapTelegramMessage } from './telegram-source-mapper.js';
import type { AdmittedTelegramMessage } from './telegram-source-types.js';
import { TELEGRAM_SOURCE_PARSER_VERSION } from './telegram-source-types.js';

const baseMsg: AdmittedTelegramMessage = {
  chatId: -1001234567890,
  chatType: 'supergroup',
  chatTitle: 'Freelancer VN',
  chatUsername: 'freelancervn',
  messageId: 48291,
  text: 'Cần dev làm landing page, inbox báo giá.',
  authorId: 123456,
  authorIsBot: false,
  authorUsername: 'buyer',
  authorFirstName: 'Nguyen',
  authorLastName: 'Van',
  publishedAt: new Date('2026-01-01T00:00:00Z'),
  isEdit: false,
  isForwarded: false,
};

describe('mapTelegramMessage', () => {
  it('maps a supergroup message with permalink and openAction', () => {
    const event = mapTelegramMessage(baseMsg, {
      sourceId: 'src-1',
      receivedAt: new Date('2026-01-01T00:00:05Z'),
      chat: { chatId: '-1001234567890', name: 'Freelancer VN', enabled: true, category: 'vn-freelance' },
    });
    expect(event.connectorType).toBe('telegram');
    expect(event.sourceId).toBe('src-1');
    expect(event.sourceEventId).toBe('telegram:-1001234567890:48291');
    expect(event.content.canonicalUrl).toBe('https://t.me/freelancervn/48291');
    expect(event.content.openAction).toEqual({ kind: 'url', url: 'https://t.me/freelancervn/48291' });
    expect(event.author?.username).toBe('buyer');
    expect(event.author?.displayName).toBe('Nguyen Van');
    expect(event.community?.kind).toBe('group');
    expect(event.community?.name).toBe('Freelancer VN');
    expect(event.platform.parserVersion).toBe(TELEGRAM_SOURCE_PARSER_VERSION);
    expect(event.platform.queryTags).toEqual(['vn-freelance']);
  });

  it('omits canonicalUrl when no public username', () => {
    const msg = { ...baseMsg, chatUsername: undefined };
    const event = mapTelegramMessage(msg, {
      sourceId: 'src-1',
      receivedAt: new Date(),
      chat: { chatId: '-1001234567890', enabled: true },
    });
    expect(event.content.canonicalUrl).toBeUndefined();
    expect(event.content.openAction).toBeUndefined();
    expect(event.community?.name).toBe('Freelancer VN');
  });

  it('uses channel kind for channel posts', () => {
    const msg = { ...baseMsg, chatType: 'channel' as const, chatUsername: 'channeljobs' };
    const event = mapTelegramMessage(msg, {
      sourceId: 'src-1',
      receivedAt: new Date(),
      chat: { chatId: '-1001234567890', enabled: true },
    });
    expect(event.community?.kind).toBe('channel');
    expect(event.platform.rawType).toBe('channel');
  });

  it('preserves edit and forwarded flags in rawPayload', () => {
    const msg = { ...baseMsg, isEdit: true, isForwarded: true };
    const event = mapTelegramMessage(msg, {
      sourceId: 'src-1',
      receivedAt: new Date(),
      chat: { chatId: '-1001234567890', enabled: true },
    });
    expect((event.rawPayload as { isEdit: boolean }).isEdit).toBe(true);
    expect((event.rawPayload as { isForwarded: boolean }).isForwarded).toBe(true);
  });
});
