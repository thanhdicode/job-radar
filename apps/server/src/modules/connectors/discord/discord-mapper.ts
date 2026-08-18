import type { RawOpportunityEvent } from '@job-radar/contracts';
import type { DiscordAllowedGuild } from '@job-radar/config';
import { DISCORD_PARSER_VERSION, type AdmittedDiscordMessage } from './discord-types.js';
import { discordPermalink, discordSourceEventId } from './discord-allowlist.js';

const SAFE_URL_SCHEMES = ['http:', 'https:'];

function safeUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    if (!SAFE_URL_SCHEMES.includes(u.protocol)) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

export interface MapDiscordMessageOptions {
  sourceId: string;
  receivedAt: Date;
  guild: DiscordAllowedGuild;
}

/**
 * Map an admitted Discord community message to the canonical
 * RawOpportunityEvent. Terminates at the existing ingestion boundary; no
 * Discord-specific scoring or persistence is performed here.
 */
export function mapDiscordMessage(
  msg: AdmittedDiscordMessage,
  opts: MapDiscordMessageOptions,
): RawOpportunityEvent {
  const sourceEventId = discordSourceEventId(msg.messageId);
  const permalink = discordPermalink(msg.guildId, msg.channelId, msg.messageId);
  const canonicalUrl = safeUrl(permalink);

  const author: RawOpportunityEvent['author'] = {};
  author.platformId = msg.authorId;
  if (msg.authorUsername) author.username = msg.authorUsername;
  if (msg.authorGlobalName) author.displayName = msg.authorGlobalName;

  const community: RawOpportunityEvent['community'] = {
    platformId: msg.guildId,
    kind: 'server',
  };
  if (msg.guildName) community.name = msg.guildName;

  const event: RawOpportunityEvent = {
    schemaVersion: 1,
    connectorType: 'discord',
    sourceId: opts.sourceId,
    sourceEventId,
    connectorReceivedAt: opts.receivedAt.toISOString(),
    sourcePublishedAt: msg.publishedAt.toISOString(),
    content: {
      textOriginal: msg.content,
      ...(canonicalUrl
        ? { canonicalUrl, openAction: { kind: 'url' as const, url: canonicalUrl } }
        : {}),
    },
    platform: {
      rawType: msg.threadId ? 'thread' : 'channel',
      queryTags: [opts.guild.name].filter((t): t is string => Boolean(t)),
      parserVersion: DISCORD_PARSER_VERSION,
    },
    author,
    community,
    rawPayload: {
      guildId: msg.guildId,
      guildName: msg.guildName,
      channelId: msg.channelId,
      channelName: msg.channelName,
      messageId: msg.messageId,
      threadId: msg.threadId,
      threadName: msg.threadName,
      authorId: msg.authorId,
      authorIsBot: msg.authorIsBot,
      isWebhook: msg.isWebhook,
      isEdit: msg.isEdit,
      replyToMessageId: msg.replyToMessageId,
    },
  };

  return event;
}
