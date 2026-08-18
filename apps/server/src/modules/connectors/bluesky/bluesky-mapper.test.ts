import { describe, it, expect } from 'vitest';
import { mapBlueskyPost, BLUESKY_PARSER_VERSION } from './bluesky-mapper.js';
import type { BlueskyPostEvent } from './bluesky.types.js';

const SOURCE_ID = '00000000-0000-0000-0000-000000000031';

function post(partial: Partial<BlueskyPostEvent> = {}): BlueskyPostEvent {
  return {
    did: 'did:plc:abc',
    rkey: 'rkey-1',
    timeUs: 1700000000000000,
    text: 'Cần dev làm website, inbox báo giá.',
    createdAt: '2024-11-14T10:00:00Z',
    langs: ['vi'],
    ...partial,
  };
}

describe('bluesky-mapper', () => {
  it('maps a buyer-intent post to a canonical event', () => {
    const event = mapBlueskyPost(post(), {
      sourceId: SOURCE_ID,
      endpointId: 'jetstream-1',
      receivedAt: new Date('2024-11-14T10:01:00Z'),
    });
    expect(event.sourceId).toBe(SOURCE_ID);
    expect(event.connectorType).toBe('bluesky');
    expect(event.sourceEventId).toBe('at://did:plc:abc/app.bsky.feed.post/rkey-1');
    expect(event.content.textOriginal).toContain('inbox báo giá');
    expect(event.content.languageHint).toBe('vi');
    expect(event.platform.parserVersion).toBe(BLUESKY_PARSER_VERSION);
    expect(event.platform.queryTags).toEqual(['jetstream-1']);
    expect(event.community?.platformId).toBe('jetstream-1');
    expect(event.author?.platformId).toBe('did:plc:abc');
    expect(event.content.canonicalUrl).toContain('bsky.app');
  });

  it('falls back to AT URI when browser URL is unparseable', () => {
    const event = mapBlueskyPost(
      post({ did: 'not-a-did', rkey: 'rkey-2' }),
      { sourceId: SOURCE_ID, endpointId: 'e', receivedAt: new Date() },
    );
    expect(event.content.canonicalUrl).toBe(event.sourceEventId);
  });

  it('omits language hint when no langs', () => {
    const event = mapBlueskyPost(post({ langs: undefined }), {
      sourceId: SOURCE_ID,
      endpointId: 'e',
      receivedAt: new Date(),
    });
    expect(event.content.languageHint).toBeUndefined();
  });
});
