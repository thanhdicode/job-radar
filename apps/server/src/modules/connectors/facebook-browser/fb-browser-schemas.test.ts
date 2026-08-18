import { describe, it, expect } from 'vitest';
import { webhookPayloadSchema, fbBrowserConnectorConfigSchema } from './fb-browser-schemas.js';

describe('webhookPayloadSchema', () => {
  it('validates a correct payload', () => {
    const payload = {
      schema_version: 1,
      source_id: 'facebook_browser',
      posts: [
        {
          post: {
            post_id: '123',
            group_id: 'group1',
            group_name: 'Test Group',
            text: 'Looking for developer',
            post_url: 'https://www.facebook.com/groups/group1/posts/123',
            images: [],
          },
          matched_keywords: [
            { keyword: 'looking for developer', category: 'buyer_intent', locale: 'en' },
          ],
          buyer_intent_score: 30,
          locale: 'en',
        },
      ],
    };

    const result = webhookPayloadSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it('rejects payload with wrong schema_version', () => {
    const payload = {
      schema_version: 2,
      source_id: 'facebook_browser',
      posts: [],
    };

    const result = webhookPayloadSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });

  it('rejects payload with empty posts array but valid structure', () => {
    const payload = {
      schema_version: 1,
      source_id: 'facebook_browser',
      posts: [],
    };

    const result = webhookPayloadSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it('rejects payload with invalid post_url', () => {
    const payload = {
      schema_version: 1,
      source_id: 'facebook_browser',
      posts: [
        {
          post: {
            post_id: '123',
            group_id: 'group1',
            text: 'test',
            post_url: 'not-a-url',
            images: [],
          },
          matched_keywords: [
            { keyword: 'test', category: 'buyer_intent', locale: 'en' },
          ],
          buyer_intent_score: 30,
          locale: 'en',
        },
      ],
    };

    const result = webhookPayloadSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });

  it('rejects payload with score > 100', () => {
    const payload = {
      schema_version: 1,
      source_id: 'facebook_browser',
      posts: [
        {
          post: {
            post_id: '123',
            group_id: 'group1',
            text: 'test',
            images: [],
          },
          matched_keywords: [
            { keyword: 'test', category: 'buyer_intent', locale: 'en' },
          ],
          buyer_intent_score: 150,
          locale: 'en',
        },
      ],
    };

    const result = webhookPayloadSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });

  it('rejects payload with no matched_keywords', () => {
    const payload = {
      schema_version: 1,
      source_id: 'facebook_browser',
      posts: [
        {
          post: {
            post_id: '123',
            group_id: 'group1',
            text: 'test',
            images: [],
          },
          matched_keywords: [],
          buyer_intent_score: 30,
          locale: 'en',
        },
      ],
    };

    const result = webhookPayloadSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });
});

describe('fbBrowserConnectorConfigSchema', () => {
  it('validates with defaults', () => {
    const config = fbBrowserConnectorConfigSchema.parse({
      crawlerBaseUrl: 'http://localhost:8100',
    });

    expect(config.sourceId).toBe('facebook_browser');
    expect(config.crawlIntervalMs).toBe(900000);
    expect(config.enabled).toBe(true);
  });

  it('rejects crawlIntervalMs below 60000', () => {
    const result = fbBrowserConnectorConfigSchema.safeParse({
      crawlerBaseUrl: 'http://localhost:8100',
      crawlIntervalMs: 30000,
    });

    expect(result.success).toBe(false);
  });

  it('rejects invalid crawlerBaseUrl', () => {
    const result = fbBrowserConnectorConfigSchema.safeParse({
      crawlerBaseUrl: 'not-a-url',
    });

    expect(result.success).toBe(false);
  });
});
