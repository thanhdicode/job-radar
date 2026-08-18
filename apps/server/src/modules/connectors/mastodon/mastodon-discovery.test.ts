import { describe, it, expect } from 'vitest';
import { discoverStreamingUrl } from './mastodon-discovery.js';
import { MastodonError } from './mastodon-errors.js';

describe('mastodon-discovery', () => {
  it('returns streaming URL from instance API', async () => {
    const fetchImpl = async (_input: unknown, init?: RequestInit) => {
      expect(init?.headers).toMatchObject({
        Accept: 'application/json',
        Authorization: 'Bearer token-123',
      });
      return new Response(
        JSON.stringify({ urls: { streaming_api: 'wss://stream.mastodon.test' } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };
    const result = await discoverStreamingUrl('https://mastodon.test', 'token-123', { fetchImpl });
    expect(result.streamingBaseUrl).toBe('wss://stream.mastodon.test');
  });

  it('falls back to default streaming path when discovery has no streaming URL', async () => {
    const fetchImpl = async () =>
      new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
    const result = await discoverStreamingUrl('https://mastodon.test', 'token', { fetchImpl });
    expect(result.streamingBaseUrl).toBe('https://mastodon.test/api/v1/streaming');
  });

  it('rejects unrelated discovered host', async () => {
    const fetchImpl = async () =>
      new Response(
        JSON.stringify({ urls: { streaming_api: 'wss://evil.example.com' } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    await expect(discoverStreamingUrl('https://mastodon.test', 'token', { fetchImpl })).rejects.toBeInstanceOf(
      MastodonError,
    );
  });

  it('classifies 401 as auth error', async () => {
    const fetchImpl = async () => new Response('Unauthorized', { status: 401 });
    await expect(discoverStreamingUrl('https://mastodon.test', 'token', { fetchImpl })).rejects.toMatchObject({
      info: { category: 'AUTH_INVALID', retryable: false },
    });
  });

  it('classifies 500 as retryable', async () => {
    const fetchImpl = async () => new Response('Oops', { status: 503 });
    await expect(discoverStreamingUrl('https://mastodon.test', 'token', { fetchImpl })).rejects.toMatchObject({
      info: { category: 'REMOTE_5XX', retryable: true },
    });
  });
});
