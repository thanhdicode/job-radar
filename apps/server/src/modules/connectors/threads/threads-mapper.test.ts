import { describe, it, expect } from 'vitest';
import { mapThreadsPost, parseThreadsTimestamp, safePermalink } from './threads-mapper.js';
import type { ThreadsPost } from './threads.types.js';
import { THREADS_PARSER_VERSION } from './threads-query-set.js';

const NOW = new Date('2026-08-12T09:00:00Z');
const SOURCE_ID = '00000000-0000-0000-0000-000000000030';

function basePost(overrides: Partial<ThreadsPost> = {}): ThreadsPost {
  return {
    id: 'threads-post-123',
    text: 'Cần người làm landing page bán hàng, cần gấp, inbox báo giá.',
    media_type: 'TEXT',
    permalink: 'https://www.threads.net/@someuser/post/abcdefg',
    timestamp: '2026-08-12T08:55:00+0000',
    username: 'someuser',
    shortcode: 'abcdefg',
    has_replies: false,
    is_quote_post: false,
    is_reply: false,
    ...overrides,
  };
}

describe('mapThreadsPost', () => {
  it('maps a full post into a canonical RawOpportunityEvent', () => {
    const event = mapThreadsPost(basePost(), { sourceId: SOURCE_ID, queryId: 'q-vi-001', receivedAt: NOW });
    expect(event.schemaVersion).toBe(1);
    expect(event.connectorType).toBe('threads');
    expect(event.sourceId).toBe(SOURCE_ID);
    expect(event.sourceEventId).toBe('threads-post-123');
    expect(event.connectorReceivedAt).toBe(NOW.toISOString());
    expect(event.content.textOriginal).toContain('Cần người làm landing page');
    expect(event.content.canonicalUrl).toBe('https://www.threads.net/@someuser/post/abcdefg');
    expect(event.sourcePublishedAt).toBe('2026-08-12T08:55:00.000Z');
    expect(event.platform.rawType).toBe('TEXT');
    expect(event.platform.queryTags).toEqual(['q-vi-001']);
    expect(event.platform.parserVersion).toBe(THREADS_PARSER_VERSION);
    expect(event.author).toEqual({ username: 'someuser' });
  });

  it('uses the provided receivedAt override', () => {
    const event = mapThreadsPost(basePost(), {
      sourceId: SOURCE_ID,
      queryId: 'q-vi-001',
      receivedAt: NOW,
    });
    expect(event.connectorReceivedAt).toBe(NOW.toISOString());
  });

  it('omits canonicalUrl when permalink is missing', () => {
    const event = mapThreadsPost(basePost({ permalink: undefined }), {
      sourceId: SOURCE_ID,
      queryId: 'q-vi-002',
    });
    expect(event.content.canonicalUrl).toBeUndefined();
  });

  it('omits canonicalUrl when permalink is a javascript: URL', () => {
    const event = mapThreadsPost(basePost({ permalink: 'javascript:alert(1)' }), {
      sourceId: SOURCE_ID,
      queryId: 'q-vi-003',
    });
    expect(event.content.canonicalUrl).toBeUndefined();
  });

  it('omits canonicalUrl when permalink is malformed', () => {
    const event = mapThreadsPost(basePost({ permalink: 'not a url' }), {
      sourceId: SOURCE_ID,
      queryId: 'q-vi-004',
    });
    expect(event.content.canonicalUrl).toBeUndefined();
  });

  it('omits author when username is missing', () => {
    const event = mapThreadsPost(basePost({ username: undefined }), {
      sourceId: SOURCE_ID,
      queryId: 'q-vi-005',
    });
    expect(event.author).toBeUndefined();
  });

  it('uses empty text when text is missing', () => {
    const event = mapThreadsPost(basePost({ text: undefined }), {
      sourceId: SOURCE_ID,
      queryId: 'q-vi-006',
    });
    expect(event.content.textOriginal).toBe('');
  });

  it('namespaces platform metadata in rawPayload without polluting canonical fields', () => {
    const event = mapThreadsPost(basePost(), { sourceId: SOURCE_ID, queryId: 'q-vi-001' });
    const meta = event.rawPayload as Record<string, unknown>;
    expect(meta['queryId']).toBe('q-vi-001');
    expect(meta['shortcode']).toBe('abcdefg');
    expect(meta['mediaType']).toBe('TEXT');
    expect(meta['permalink']).toBe('https://www.threads.net/@someuser/post/abcdefg');
  });

  it('parses Threads timestamp with colon-less offset', () => {
    expect(parseThreadsTimestamp('2026-08-12T08:55:00+0000')).toEqual(new Date('2026-08-12T08:55:00.000Z'));
    expect(parseThreadsTimestamp('2026-08-12T08:55:00+07:00')).toEqual(new Date('2026-08-12T01:55:00.000Z'));
  });

  it('returns null for an invalid timestamp', () => {
    expect(parseThreadsTimestamp('not-a-date')).toBeNull();
  });
});

describe('safePermalink', () => {
  it('accepts http and https', () => {
    expect(safePermalink('http://example.com/p')).toBe('http://example.com/p');
    expect(safePermalink('https://www.threads.net/@u/post/x')).toBe('https://www.threads.net/@u/post/x');
  });
  it('rejects javascript: and data:', () => {
    expect(safePermalink('javascript:alert(1)')).toBeNull();
    expect(safePermalink('data:text/html,evil')).toBeNull();
  });
  it('returns null for undefined/empty', () => {
    expect(safePermalink(undefined)).toBeNull();
    expect(safePermalink('')).toBeNull();
  });
});
