import type { DiscordConfig, DiscordAllowedGuild } from '@job-radar/config';

export interface DiscordAdmissionResult {
  admitted: boolean;
  reason: DiscordAdmissionReason;
  /** The matched allowed-guild registry entry, when admitted. */
  guild?: DiscordAllowedGuild;
}

export type DiscordAdmissionReason =
  | 'admitted'
  | 'guild_not_allowed'
  | 'channel_not_allowed'
  | 'bot_author_ignored'
  | 'webhook_author_ignored'
  | 'empty_message'
  | 'edit_ignored'
  | 'thread_ignored'
  | 'missing_guild_id';

/**
 * Allowlist admission for Discord Gateway messages.
 *
 * Default is DENY. Only explicitly allowlisted guild IDs pass, and within an
 * allowed guild, only allowlisted channel IDs (or no channel filter when the
 * guild entry has no enabled channels — meaning "all channels in this guild").
 */
export function admitDiscordMessage(
  cfg: DiscordConfig,
  guildId: string | undefined,
  channelId: string,
  content: string,
  authorIsBot: boolean,
  isWebhook: boolean,
  isEdit: boolean,
  threadId: string | undefined,
): DiscordAdmissionResult {
  if (!guildId) {
    return { admitted: false, reason: 'missing_guild_id' };
  }

  // 1. Guild allowlist (default deny).
  const guild = cfg.allowedGuilds.find((g) => g.enabled && g.guildId === guildId);
  if (!guild) {
    return { admitted: false, reason: 'guild_not_allowed' };
  }

  // 2. Channel allowlist. If the guild has any enabled channels, only those
  //    channels are admitted. If the guild has no enabled channels, all
  //    channels in the guild are admitted (whole-guild monitoring).
  const enabledChannels = guild.channels.filter((c) => c.enabled);
  if (enabledChannels.length > 0) {
    const channel = enabledChannels.find((c) => c.channelId === channelId);
    if (!channel) {
      return { admitted: false, reason: 'channel_not_allowed' };
    }
  }

  // 3. Thread filter.
  if (threadId && !cfg.includeThreads) {
    return { admitted: false, reason: 'thread_ignored' };
  }

  // 4. Edit filter.
  if (isEdit && !cfg.includeMessageUpdates) {
    return { admitted: false, reason: 'edit_ignored' };
  }

  // 5. Bot author filter (self-loop protection).
  if (authorIsBot && !cfg.includeBotMessages) {
    return { admitted: false, reason: 'bot_author_ignored' };
  }

  // 6. Webhook author filter.
  if (isWebhook && !cfg.includeWebhookMessages) {
    return { admitted: false, reason: 'webhook_author_ignored' };
  }

  // 7. Empty message filter.
  if (content.length === 0) {
    return { admitted: false, reason: 'empty_message' };
  }

  return { admitted: true, reason: 'admitted', guild };
}

/**
 * Build the canonical source event id for a Discord message.
 *
 * Discord message IDs are globally unique snowflakes, so the message ID alone
 * is sufficient for idempotency across resume/reconnect.
 */
export function discordSourceEventId(messageId: string): string {
  return `discord:${messageId}`;
}

/**
 * Build a safe Discord permalink. Discord message links are always derivable
 * from guild/channel/message IDs for users with access.
 */
export function discordPermalink(guildId: string, channelId: string, messageId: string): string | null {
  if (!guildId || !channelId || !messageId) return null;
  if (!/^\d+$/.test(guildId) || !/^\d+$/.test(channelId) || !/^\d+$/.test(messageId)) return null;
  return `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;
}
