import { describe, expect, it } from 'vitest';
import { mapDiscordMessage } from './discord-mapper.js';
import type { AdmittedDiscordMessage } from './discord-types.js';
import { DISCORD_PARSER_VERSION } from './discord-types.js';

const baseMsg: AdmittedDiscordMessage = {
  messageId: '999',
  channelId: '222',
  guildId: '111',
  channelName: 'freelance-jobs',
  guildName: 'VN Devs',
  content: 'Cần dev làm landing page, inbox báo giá.',
  authorId: '123456',
  authorUsername: 'buyer',
  authorGlobalName: 'Buyer',
  authorIsBot: false,
  isWebhook: false,
  publishedAt: new Date('2026-01-01T00:00:00Z'),
  isEdit: false,
};

describe('mapDiscordMessage', () => {
  it('maps a message with permalink and openAction', () => {
    const event = mapDiscordMessage(baseMsg, {
      sourceId: 'src-1',
      receivedAt: new Date('2026-01-01T00:00:05Z'),
      guild: { guildId: '111', name: 'VN Devs', enabled: true, channels: [] },
    });
    expect(event.connectorType).toBe('discord');
    expect(event.sourceId).toBe('src-1');
    expect(event.sourceEventId).toBe('discord:999');
    expect(event.content.canonicalUrl).toBe('https://discord.com/channels/111/222/999');
    expect(event.content.openAction).toEqual({ kind: 'url', url: 'https://discord.com/channels/111/222/999' });
    expect(event.author?.username).toBe('buyer');
    expect(event.author?.displayName).toBe('Buyer');
    expect(event.community?.kind).toBe('server');
    expect(event.community?.name).toBe('VN Devs');
    expect(event.platform.parserVersion).toBe(DISCORD_PARSER_VERSION);
  });

  it('uses thread rawType when threadId present', () => {
    const msg = { ...baseMsg, threadId: 'thread-1', threadName: 'gigs' };
    const event = mapDiscordMessage(msg, {
      sourceId: 'src-1',
      receivedAt: new Date(),
      guild: { guildId: '111', enabled: true, channels: [] },
    });
    expect(event.platform.rawType).toBe('thread');
  });

  it('preserves edit and webhook flags in rawPayload', () => {
    const msg = { ...baseMsg, isEdit: true, isWebhook: true };
    const event = mapDiscordMessage(msg, {
      sourceId: 'src-1',
      receivedAt: new Date(),
      guild: { guildId: '111', enabled: true, channels: [] },
    });
    expect((event.rawPayload as { isEdit: boolean }).isEdit).toBe(true);
    expect((event.rawPayload as { isWebhook: boolean }).isWebhook).toBe(true);
  });
});
