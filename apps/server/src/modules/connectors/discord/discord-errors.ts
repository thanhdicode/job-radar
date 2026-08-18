import { DiscordCloseCode } from './discord-types.js';

export type DiscordErrorCategory =
  | 'AUTH_FAILED'
  | 'DISALLOWED_INTENTS'
  | 'INVALID_INTENTS'
  | 'INVALID_TOKEN'
  | 'INVALID_SESSION'
  | 'RATE_LIMITED'
  | 'SESSION_TIMEOUT'
  | 'TRANSIENT_NETWORK'
  | 'GATEWAY_ERROR'
  | 'PARSER_SCHEMA'
  | 'CONFIG_INVALID'
  | 'ABORTED'
  | 'UNKNOWN';

export interface DiscordErrorInfo {
  category: DiscordErrorCategory;
  /** True when a bounded retry is appropriate. */
  retryable: boolean;
  /** Discord close code when known. */
  closeCode?: number;
  safeMessage: string;
}

export class DiscordError extends Error {
  readonly info: DiscordErrorInfo;
  constructor(info: DiscordErrorInfo) {
    super(info.safeMessage);
    this.name = 'DiscordError';
    this.info = info;
  }
  get category(): DiscordErrorCategory {
    return this.info.category;
  }
  get retryable(): boolean {
    return this.info.retryable;
  }
}

/**
 * Classify a Discord Gateway close code.
 *
 * Reference: https://discord.com/developers/docs/topics/opcodes-and-status-codes
 */
export function classifyCloseCode(code: number | undefined | null): DiscordErrorInfo {
  if (code === undefined || code === null) {
    return {
      category: 'TRANSIENT_NETWORK',
      retryable: true,
      safeMessage: 'Discord Gateway closed without a close code',
    };
  }
  switch (code) {
    case DiscordCloseCode.AUTHENTICATION_FAILED:
      return {
        category: 'AUTH_FAILED',
        retryable: false,
        closeCode: code,
        safeMessage: 'Discord Gateway authentication failed (4004) — invalid bot token',
      };
    case DiscordCloseCode.DISALLOWED_INTENTS:
      return {
        category: 'DISALLOWED_INTENTS',
        retryable: false,
        closeCode: code,
        safeMessage:
          'Discord Gateway disallowed intents (4014) — MESSAGE_CONTENT or other privileged intent not enabled for this bot',
      };
    case DiscordCloseCode.INVALID_INTENTS:
      return {
        category: 'INVALID_INTENTS',
        retryable: false,
        closeCode: code,
        safeMessage: 'Discord Gateway invalid intents (4013)',
      };
    case DiscordCloseCode.NOT_AUTHENTICATED:
      return {
        category: 'AUTH_FAILED',
        retryable: false,
        closeCode: code,
        safeMessage: 'Discord Gateway not authenticated (4003)',
      };
    case DiscordCloseCode.INVALID_API_VERSION:
      return {
        category: 'GATEWAY_ERROR',
        retryable: false,
        closeCode: code,
        safeMessage: 'Discord Gateway invalid API version (4012)',
      };
    case DiscordCloseCode.INVALID_SHARD:
    case DiscordCloseCode.SHARDING_REQUIRED:
      return {
        category: 'GATEWAY_ERROR',
        retryable: false,
        closeCode: code,
        safeMessage: `Discord Gateway shard error (${code})`,
      };
    case DiscordCloseCode.RATE_LIMITED:
      return {
        category: 'RATE_LIMITED',
        retryable: true,
        closeCode: code,
        safeMessage: 'Discord Gateway rate limited (4008)',
      };
    case DiscordCloseCode.SESSION_TIMEOUT:
      return {
        category: 'SESSION_TIMEOUT',
        retryable: true,
        closeCode: code,
        safeMessage: 'Discord Gateway session timeout (4009) — will re-identify',
      };
    case DiscordCloseCode.INVALID_SEQ:
      return {
        category: 'INVALID_SESSION',
        retryable: true,
        closeCode: code,
        safeMessage: 'Discord Gateway invalid sequence (4007) — will re-identify',
      };
    case DiscordCloseCode.UNKNOWN_ERROR:
    case DiscordCloseCode.UNKNOWN_OPCODE:
    case DiscordCloseCode.DECODE_ERROR:
    case DiscordCloseCode.ALREADY_AUTHENTICATED:
      return {
        category: 'GATEWAY_ERROR',
        retryable: true,
        closeCode: code,
        safeMessage: `Discord Gateway recoverable error (${code})`,
      };
    default:
      if (code >= 1000 && code < 4000) {
        // Standard WebSocket close codes are generally retryable for a long-lived
        // bot connection (e.g. 1000 normal closure, 1006 abnormal closure, 1011
        // server error). We treat them as transient and reconnect.
        return {
          category: 'TRANSIENT_NETWORK',
          retryable: true,
          closeCode: code,
          safeMessage: `Discord Gateway standard close (${code})`,
        };
      }
      return {
        category: 'UNKNOWN',
        retryable: true,
        closeCode: code,
        safeMessage: `Discord Gateway unknown close code (${code})`,
      };
  }
}
