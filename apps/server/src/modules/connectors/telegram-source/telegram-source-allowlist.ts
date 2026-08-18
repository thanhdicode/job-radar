import type { TelegramSourceChat, TelegramSourceConfig } from '@job-radar/config';
import type { AdmittedTelegramMessage, TelegramChatType } from './telegram-source-types.js';

export interface AdmissionResult {
  admitted: boolean;
  reason: TelegramAdmissionReason;
  /** The matched allowed-chat registry entry, when admitted. */
  chat?: TelegramSourceChat;
}

export type TelegramAdmissionReason =
  | 'admitted'
  | 'chat_type_disabled'
  | 'chat_not_allowed'
  | 'bot_author_ignored'
  | 'empty_message'
  | 'edit_ignored'
  | 'text_too_long';

/**
 * Allowlist admission for Telegram community updates.
 *
 * Default is DENY. Only explicitly allowlisted chat IDs pass. Chat-type
 * filters (groups/supergroups/channels) are applied first, then the chat ID
 * allowlist, then message-type and content checks.
 */
export function admitTelegramMessage(
  cfg: TelegramSourceConfig,
  chatId: number,
  chatType: TelegramChatType,
  text: string,
  authorIsBot: boolean,
  isEdit: boolean,
): AdmissionResult {
  // 1. Chat type filter.
  if (chatType === 'group' && !cfg.includeGroups) {
    return { admitted: false, reason: 'chat_type_disabled' };
  }
  if (chatType === 'supergroup' && !cfg.includeSupergroups) {
    return { admitted: false, reason: 'chat_type_disabled' };
  }
  if (chatType === 'channel' && !cfg.includeChannels) {
    return { admitted: false, reason: 'chat_type_disabled' };
  }
  if (chatType === 'private') {
    // Private chats are never monitored as community sources.
    return { admitted: false, reason: 'chat_type_disabled' };
  }

  // 2. Chat ID allowlist (default deny).
  const chat = cfg.allowedChats.find((c) => c.enabled && c.chatId === String(chatId));
  if (!chat) {
    return { admitted: false, reason: 'chat_not_allowed' };
  }

  // 3. Edit filter.
  if (isEdit && !cfg.includeEditedMessages) {
    return { admitted: false, reason: 'edit_ignored' };
  }

  // 4. Bot author filter (self-loop protection).
  if (authorIsBot && !cfg.includeBotMessages) {
    return { admitted: false, reason: 'bot_author_ignored' };
  }

  // 5. Empty message filter.
  if (text.length === 0) {
    return { admitted: false, reason: 'empty_message' };
  }

  // 6. Text length cap.
  if (text.length > cfg.maxTextLength) {
    return { admitted: false, reason: 'text_too_long' };
  }

  return { admitted: true, reason: 'admitted', chat };
}

/**
 * Build the canonical source event id for a Telegram message.
 *
 * Telegram `message_id` is scoped to the chat, so the canonical id combines
 * chatId and messageId. This guarantees idempotency across replayed webhook
 * updates.
 */
export function telegramSourceEventId(chatId: number, messageId: number): string {
  return `telegram:${chatId}:${messageId}`;
}

/**
 * Build a safe public Telegram permalink when the chat has a public username.
 *
 * Returns null for chats without a public username — never invents URLs.
 */
export function telegramPermalink(chatUsername: string | undefined, messageId: number): string | null {
  if (!chatUsername) return null;
  if (!/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(chatUsername)) return null;
  return `https://t.me/${chatUsername}/${messageId}`;
}

export type { AdmittedTelegramMessage };
