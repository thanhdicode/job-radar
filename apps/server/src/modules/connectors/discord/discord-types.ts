/**
 * Discord Gateway event types for the community source connector.
 *
 * Only the fields needed for opportunity detection are typed. The full Gateway
 * payload is far larger; we treat unknown fields as passthrough and never
 * persist the raw payload. All input is untrusted and validated with Zod at
 * the boundary.
 */

export const DISCORD_PARSER_VERSION = 'discord-gateway-v1.0.0';

/** Discord Gateway opcodes. */
export const DiscordOp = {
  DISPATCH: 0,
  HEARTBEAT: 1,
  IDENTIFY: 2,
  RESUME: 6,
  RECONNECT: 7,
  INVALID_SESSION: 9,
  HELLO: 10,
  HEARTBEAT_ACK: 11,
  REQUEST_GUILD_MEMBERS: 8,
} as const;

/** Discord Gateway close codes. */
export const DiscordCloseCode = {
  UNKNOWN_ERROR: 4000,
  UNKNOWN_OPCODE: 4001,
  DECODE_ERROR: 4002,
  NOT_AUTHENTICATED: 4003,
  AUTHENTICATION_FAILED: 4004,
  ALREADY_AUTHENTICATED: 4005,
  INVALID_SEQ: 4007,
  RATE_LIMITED: 4008,
  SESSION_TIMEOUT: 4009,
  INVALID_SHARD: 4010,
  SHARDING_REQUIRED: 4011,
  INVALID_API_VERSION: 4012,
  INVALID_INTENTS: 4013,
  DISALLOWED_INTENTS: 4014,
} as const;

/** Intent bitmasks. */
export const DiscordIntent = {
  GUILDS: 1 << 0,
  GUILD_MEMBERS: 1 << 1,
  GUILD_MESSAGES: 1 << 9,
  MESSAGE_CONTENT: 1 << 15,
} as const;

export interface DiscordHelloData {
  heartbeat_interval: number;
}

export interface DiscordReadyData {
  v: number;
  session_id: string;
  user: { id: string; username: string };
  guilds?: unknown[];
}

export interface DiscordAuthor {
  id: string;
  username?: string;
  global_name?: string;
  bot?: boolean;
}

export interface DiscordMessage {
  id: string;
  channel_id: string;
  guild_id?: string;
  author: DiscordAuthor;
  content: string;
  timestamp: string;
  /** True when the message was sent by a webhook. */
  webhook_id?: string;
  /** Thread id when the message is in a forum/thread. */
  thread?: { id: string; name: string };
  /** Reply reference message id. */
  referenced_message?: DiscordMessage;
  /** Edited timestamp (null when not edited). */
  edited_timestamp?: string | null;
}

export type DiscordDispatchName =
  | 'READY'
  | 'RESUMED'
  | 'MESSAGE_CREATE'
  | 'MESSAGE_UPDATE'
  | 'MESSAGE_DELETE'
  | 'other';

export interface DiscordDispatchEvent {
  op: typeof DiscordOp.DISPATCH;
  s: number | null;
  t: string;
  d: unknown;
}

export interface DiscordHelloEvent {
  op: typeof DiscordOp.HELLO;
  d: DiscordHelloData;
}

export interface DiscordGatewayEvent {
  op: number;
  s?: number | null | undefined;
  t?: string | null | undefined;
  d?: unknown;
}

/**
 * Admitted Discord message after schema validation and admission filtering.
 * Carries only the fields needed downstream.
 */
export interface AdmittedDiscordMessage {
  messageId: string;
  channelId: string;
  guildId: string;
  channelName?: string | undefined;
  guildName?: string | undefined;
  threadId?: string | undefined;
  threadName?: string | undefined;
  content: string;
  authorId: string;
  authorUsername?: string | undefined;
  authorGlobalName?: string | undefined;
  authorIsBot: boolean;
  isWebhook: boolean;
  publishedAt: Date;
  isEdit: boolean;
  replyToMessageId?: string | undefined;
}
