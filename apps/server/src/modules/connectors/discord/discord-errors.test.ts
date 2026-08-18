import { describe, expect, it } from 'vitest';
import { classifyCloseCode, DiscordError } from './discord-errors.js';
import { DiscordCloseCode } from './discord-types.js';

describe('classifyCloseCode', () => {
  it('classifies AUTHENTICATION_FAILED as fatal', () => {
    const info = classifyCloseCode(DiscordCloseCode.AUTHENTICATION_FAILED);
    expect(info.category).toBe('AUTH_FAILED');
    expect(info.retryable).toBe(false);
  });

  it('classifies DISALLOWED_INTENTS as fatal', () => {
    const info = classifyCloseCode(DiscordCloseCode.DISALLOWED_INTENTS);
    expect(info.category).toBe('DISALLOWED_INTENTS');
    expect(info.retryable).toBe(false);
  });

  it('classifies INVALID_INTENTS as fatal', () => {
    const info = classifyCloseCode(DiscordCloseCode.INVALID_INTENTS);
    expect(info.category).toBe('INVALID_INTENTS');
    expect(info.retryable).toBe(false);
  });

  it('classifies SESSION_TIMEOUT as retryable', () => {
    const info = classifyCloseCode(DiscordCloseCode.SESSION_TIMEOUT);
    expect(info.category).toBe('SESSION_TIMEOUT');
    expect(info.retryable).toBe(true);
  });

  it('classifies RATE_LIMITED as retryable', () => {
    const info = classifyCloseCode(DiscordCloseCode.RATE_LIMITED);
    expect(info.category).toBe('RATE_LIMITED');
    expect(info.retryable).toBe(true);
  });

  it('classifies UNKNOWN_ERROR as retryable', () => {
    const info = classifyCloseCode(DiscordCloseCode.UNKNOWN_ERROR);
    expect(info.retryable).toBe(true);
  });

  it('classifies undefined close code as transient', () => {
    const info = classifyCloseCode(undefined);
    expect(info.category).toBe('TRANSIENT_NETWORK');
    expect(info.retryable).toBe(true);
  });

  it('classifies standard WebSocket 1006 as transient', () => {
    const info = classifyCloseCode(1006);
    expect(info.category).toBe('TRANSIENT_NETWORK');
    expect(info.retryable).toBe(true);
  });
});

describe('DiscordError', () => {
  it('preserves category and retryable', () => {
    const err = new DiscordError({
      category: 'AUTH_FAILED',
      retryable: false,
      safeMessage: 'auth failed',
    });
    expect(err.category).toBe('AUTH_FAILED');
    expect(err.retryable).toBe(false);
    expect(err.message).toBe('auth failed');
    expect(err.name).toBe('DiscordError');
  });
});
