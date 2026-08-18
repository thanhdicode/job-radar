import type { RawOpportunityEvent } from '@job-radar/contracts';
import type { TelegramSourceChat } from '@job-radar/config';
import { TELEGRAM_SOURCE_PARSER_VERSION, type AdmittedTelegramMessage } from './telegram-source-types.js';
import { telegramPermalink, telegramSourceEventId } from './telegram-source-allowlist.js';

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

export interface MapTelegramMessageOptions {
  sourceId: string;
  receivedAt: Date;
  chat: TelegramSourceChat;
}

/**
 * Map an admitted Telegram community message to the canonical
 * RawOpportunityEvent. Terminates at the existing ingestion boundary; no
 * Telegram-specific scoring or persistence is performed here.
 */
export function mapTelegramMessage(
  msg: AdmittedTelegramMessage,
  opts: MapTelegramMessageOptions,
): RawOpportunityEvent {
  const sourceEventId = telegramSourceEventId(msg.chatId, msg.messageId);
  const permalink = telegramPermalink(msg.chatUsername, msg.messageId);
  const canonicalUrl = safeUrl(permalink);

  const author: RawOpportunityEvent['author'] = {};
  if (msg.authorId !== undefined) author.platformId = String(msg.authorId);
  if (msg.authorUsername) author.username = msg.authorUsername;
  const displayName = [msg.authorFirstName, msg.authorLastName].filter(Boolean).join(' ').trim();
  if (displayName) author.displayName = displayName;

  const community: RawOpportunityEvent['community'] = {
    platformId: String(msg.chatId),
    kind: msg.chatType === 'channel' ? 'channel' : 'group',
  };
  // Prefer the chat title from the Telegram update, fall back to the
  // allowlist-configured name, then to the @username.
  if (msg.chatTitle) {
    community.name = msg.chatTitle;
  } else if (opts.chat.name) {
    community.name = opts.chat.name;
  } else if (msg.chatUsername) {
    community.name = `@${msg.chatUsername}`;
  }

  const event: RawOpportunityEvent = {
    schemaVersion: 1,
    connectorType: 'telegram',
    sourceId: opts.sourceId,
    sourceEventId,
    connectorReceivedAt: opts.receivedAt.toISOString(),
    sourcePublishedAt: msg.publishedAt.toISOString(),
    content: {
      textOriginal: msg.text,
      ...(canonicalUrl
        ? { canonicalUrl, openAction: { kind: 'url' as const, url: canonicalUrl } }
        : {}),
    },
    platform: {
      rawType: msg.chatType,
      queryTags: [opts.chat.category].filter((t): t is string => Boolean(t)),
      parserVersion: TELEGRAM_SOURCE_PARSER_VERSION,
    },
    ...(Object.keys(author).length > 0 ? { author } : {}),
    community,
    rawPayload: {
      chatId: msg.chatId,
      chatType: msg.chatType,
      chatUsername: msg.chatUsername,
      messageId: msg.messageId,
      messageThreadId: msg.messageThreadId,
      authorId: msg.authorId,
      authorIsBot: msg.authorIsBot,
      isEdit: msg.isEdit,
      isForwarded: msg.isForwarded,
      replyToMessageId: msg.replyToMessageId,
      senderChatId: msg.senderChatId,
      category: opts.chat.category,
    },
  };

  return event;
}
