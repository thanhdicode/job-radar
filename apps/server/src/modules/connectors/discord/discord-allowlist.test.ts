import { describe, expect, it } from 'vitest';
import type { DiscordConfig } from '@job-radar/config';
import {
  admitDiscordMessage,
  discordPermalink,
  discordSourceEventId,
} from './discord-allowlist.js';

const baseConfig: DiscordConfig = {
  enabled: true,
  botToken: 'valid-discord-bot-token',
  allowedGuilds: [
    {
      guildId: '111',
      name: 'VN Devs',
      enabled: true,
      channels: [
        { channelId: '222', name: 'freelance-jobs', enabled: true },
        { channelId: '333', name: 'disabled-channel', enabled: false },
      ],
    },
    {
      guildId: '444',
      name: 'Whole Guild',
      enabled: true,
      channels: [],
    },
    {
      guildId: '555',
      name: 'Disabled Guild',
      enabled: false,
      channels: [],
    },
  ],
  messageContentIntent: true,
  includeBotMessages: false,
  includeWebhookMessages: false,
  includeMessageUpdates: false,
  includeThreads: true,
  gatewayConnectTimeoutMs: 30000,
  gatewayIdleTimeoutMs: 60000,
  reconnectMinMs: 1000,
  reconnectMaxMs: 30000,
  maxEventBytes: 1024 * 1024,
  maxInflightMessages: 256,
};

describe('Discord allowlist', () => {
  it('admits allowlisted guild + channel', () => {
    const r = admitDiscordMessage(baseConfig, '111', '222', 'Cần dev', false, false, false, undefined);
    expect(r.admitted).toBe(true);
    expect(r.reason).toBe('admitted');
    expect(r.guild?.name).toBe('VN Devs');
  });

  it('admits whole-guild monitoring when no enabled channels', () => {
    const r = admitDiscordMessage(baseConfig, '444', '999', 'Cần dev', false, false, false, undefined);
    expect(r.admitted).toBe(true);
  });

  it('denies non-allowlisted guild', () => {
    const r = admitDiscordMessage(baseConfig, '999', '222', 'Cần dev', false, false, false, undefined);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('guild_not_allowed');
  });

  it('denies disabled guild', () => {
    const r = admitDiscordMessage(baseConfig, '555', '222', 'Cần dev', false, false, false, undefined);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('guild_not_allowed');
  });

  it('denies non-allowlisted channel in filtered guild', () => {
    const r = admitDiscordMessage(baseConfig, '111', '999', 'Cần dev', false, false, false, undefined);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('channel_not_allowed');
  });

  it('denies disabled channel', () => {
    const r = admitDiscordMessage(baseConfig, '111', '333', 'Cần dev', false, false, false, undefined);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('channel_not_allowed');
  });

  it('denies bot-authored messages by default', () => {
    const r = admitDiscordMessage(baseConfig, '111', '222', 'Cần dev', true, false, false, undefined);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('bot_author_ignored');
  });

  it('denies webhook-authored messages by default', () => {
    const r = admitDiscordMessage(baseConfig, '111', '222', 'Cần dev', false, true, false, undefined);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('webhook_author_ignored');
  });

  it('denies edited messages by default', () => {
    const r = admitDiscordMessage(baseConfig, '111', '222', 'Cần dev', false, false, true, undefined);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('edit_ignored');
  });

  it('denies thread messages when includeThreads=false', () => {
    const cfg = { ...baseConfig, includeThreads: false };
    const r = admitDiscordMessage(cfg, '111', '222', 'Cần dev', false, false, false, 'thread-1');
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('thread_ignored');
  });

  it('denies empty messages', () => {
    const r = admitDiscordMessage(baseConfig, '111', '222', '', false, false, false, undefined);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('empty_message');
  });

  it('denies missing guild id', () => {
    const r = admitDiscordMessage(baseConfig, undefined, '222', 'Cần dev', false, false, false, undefined);
    expect(r.admitted).toBe(false);
    expect(r.reason).toBe('missing_guild_id');
  });
});

describe('discordSourceEventId', () => {
  it('uses the message id', () => {
    expect(discordSourceEventId('123456789')).toBe('discord:123456789');
  });
});

describe('discordPermalink', () => {
  it('builds safe permalink for valid IDs', () => {
    expect(discordPermalink('111', '222', '333')).toBe('https://discord.com/channels/111/222/333');
  });

  it('returns null for missing IDs', () => {
    expect(discordPermalink('', '222', '333')).toBeNull();
    expect(discordPermalink('111', '', '333')).toBeNull();
    expect(discordPermalink('111', '222', '')).toBeNull();
  });

  it('returns null for non-numeric IDs', () => {
    expect(discordPermalink('abc', '222', '333')).toBeNull();
  });
});
