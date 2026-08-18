import { describe, expect, it } from 'vitest';
import { buildXPermalink, canonicalXSourceEventId, mapXEvent } from './x-mapper.js';
import type { XStreamEvent } from './x-types.js';

const event: XStreamEvent = {
  data: {
    id: '333',
    text: 'Need someone to build a website. DM quote.',
    author_id: '42',
    created_at: '2026-08-12T00:00:00Z',
    lang: 'en',
    conversation_id: '999',
    edit_history_tweet_ids: ['111', '222', '333'],
  },
  matching_rules: [{ id: 'remote-rule', tag: 'jobradar:v1:en:web:01' }],
  includes: { users: [{ id: '42', username: 'buyer_test', name: 'Buyer Test' }] },
};

describe('X mapper', () => {
  it('canonicalizes edited posts to earliest edit-history id', () => {
    expect(canonicalXSourceEventId(event)).toBe('111');
    const raw = mapXEvent(event, {
      sourceId: '00000000-0000-0000-0000-000000000033',
      receivedAt: new Date('2026-08-12T00:00:10Z'),
    });
    expect(raw.sourceEventId).toBe('111');
    expect(raw.author?.username).toBe('buyer_test');
    expect(raw.content.canonicalUrl).toBe('https://x.com/buyer_test/status/333');
    expect(raw.platform.queryTags).toEqual(['jobradar:v1:en:web:01']);
  });

  it('builds only safe permalinks', () => {
    expect(buildXPermalink('buyer_test', '123')).toBe('https://x.com/buyer_test/status/123');
    expect(buildXPermalink('bad/name', '123')).toBeUndefined();
    expect(buildXPermalink('buyer', 'abc')).toBeUndefined();
  });
});

