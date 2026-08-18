import { describe, it, expect } from 'vitest';
import { parseBlueskyPostEvent, BLUESKY_POST_COLLECTION } from './bluesky.types.js';

describe('bluesky.types', () => {
  const base = {
    did: 'did:plc:abc',
    time_us: 1700000000000000,
    kind: 'commit',
    commit: {
      rev: 'x',
      operation: 'create',
      collection: BLUESKY_POST_COLLECTION,
      rkey: 'rkey-1',
      record: {
        $type: BLUESKY_POST_COLLECTION,
        text: 'Cần dev làm website, inbox báo giá.',
        createdAt: '2024-11-14T10:00:00Z',
        langs: ['vi'],
      },
    },
  };

  it('parses a valid create post event', () => {
    const post = parseBlueskyPostEvent(base);
    expect(post).not.toBeNull();
    expect(post!.did).toBe('did:plc:abc');
    expect(post!.rkey).toBe('rkey-1');
    expect(post!.text).toContain('dev làm website');
    expect(post!.langs).toEqual(['vi']);
  });

  it('rejects non-commit events', () => {
    const invalid = { ...base, kind: 'identity' };
    expect(parseBlueskyPostEvent(invalid)).toBeNull();
  });

  it('rejects delete operations', () => {
    const invalid = {
      ...base,
      commit: { ...base.commit, operation: 'delete' },
    };
    expect(parseBlueskyPostEvent(invalid)).toBeNull();
  });

  it('rejects non-post collections', () => {
    const invalid = {
      ...base,
      commit: { ...base.commit, collection: 'app.bsky.feed.like' },
    };
    expect(parseBlueskyPostEvent(invalid)).toBeNull();
  });

  it('rejects missing record text', () => {
    const invalid = {
      ...base,
      commit: { ...base.commit, record: { $type: BLUESKY_POST_COLLECTION, createdAt: 'x' } },
    };
    expect(parseBlueskyPostEvent(invalid)).toBeNull();
  });
});
