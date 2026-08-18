/**
 * Telegram Bot API update types for the community source connector.
 *
 * Only the fields needed for opportunity detection are typed. The full Update
 * object is far larger; we treat unknown fields as passthrough and never persist
 * the raw payload. All input is untrusted and validated with Zod at the
 * boundary.
 */

export const TELEGRAM_SOURCE_PARSER_VERSION = 'telegram-source-v1.0.0';

export type TelegramChatType = 'private' | 'group' | 'supergroup' | 'channel';

export interface TelegramChat {
  id: number;
  type: TelegramChatType;
  title?: string | undefined;
  username?: string | undefined;
  first_name?: string | undefined;
  last_name?: string | undefined;
}

export interface TelegramUser {
  id: number;
  is_bot: boolean;
  first_name?: string | undefined;
  last_name?: string | undefined;
  username?: string | undefined;
}

export interface TelegramMessage {
  message_id: number;
  date: number;
  chat: TelegramChat;
  from?: TelegramUser | undefined;
  sender_chat?: TelegramChat | undefined;
  text?: string | undefined;
  caption?: string | undefined;
  /** Thread id in supergroups (forum topics). */
  message_thread_id?: number | undefined;
  /** Forward origin metadata — preserved as a small flag, not full payload. */
  forward_from?: TelegramUser | undefined;
  forward_from_chat?: TelegramChat | undefined;
  /** Reply-to message id, when present. */
  reply_to_message?: TelegramMessage | undefined;
}

/**
 * Admitted Telegram update after schema validation and admission filtering.
 * Carries only the fields needed downstream.
 */
export interface AdmittedTelegramMessage {
  chatId: number;
  chatType: TelegramChatType;
  chatTitle?: string | undefined;
  chatUsername?: string | undefined;
  messageId: number;
  messageThreadId?: number | undefined;
  text: string;
  authorId?: number | undefined;
  authorIsBot: boolean;
  authorUsername?: string | undefined;
  authorFirstName?: string | undefined;
  authorLastName?: string | undefined;
  /** Sender chat (channel posts in groups) id when present. */
  senderChatId?: number | undefined;
  senderChatTitle?: string | undefined;
  publishedAt: Date;
  /** True when this is an edited_message/edited_channel_post update. */
  isEdit: boolean;
  /** True when the message was forwarded. */
  isForwarded: boolean;
  /** Reply-to message id when present. */
  replyToMessageId?: number | undefined;
}

export type TelegramSourceUpdateKind = 'message' | 'channel_post' | 'edited_message' | 'edited_channel_post' | 'other';

export interface ParsedTelegramUpdate {
  kind: TelegramSourceUpdateKind;
  message?: TelegramMessage | undefined;
  isEdit: boolean;
}
