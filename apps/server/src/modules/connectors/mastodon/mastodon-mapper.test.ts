import { describe, it, expect } from 'vitest';
import { mapMastodonStatus, MASTODON_PARSER_VERSION } from './mastodon-mapper.js';
import type { MastodonStatus } from './mastodon-types.js';

const SOURCE_ID = '00000000-0000-0000-0000-000000000032';

function status(partial: Partial<MastodonStatus> = {}): MastodonStatus {
  return {
    id: '123',
    uri: 'https://mastodon.social/users/test/statuses/123',
    url: 'https://mastodon.social/@test/123',
    content: '<p>Cần dev làm website, inbox báo giá.</p>',
    created_at: '2024-11-14T10:00:00Z',
    language: 'vi',
    visibility: 'public',
    account: { id: 'acct-1', acct: 'test@mastodon.social', display_name: 'Test User' },
    tags: [{ name: 'freelance' }],
    ...partial,
  } as MastodonStatus;
}

describe('mastodon-mapper', () => {
  it('maps a buyer-intent status to a canonical event', () => {
    const event = mapMastodonStatus(status(), {
      sourceId: SOURCE_ID,
      instanceId: 'mastodon-social',
      receivedAt: new Date('2024-11-14T10:01:00Z'),
      includeReblogs: false,
    });
    expect(event).not.toBeNull();
    expect(event!.sourceId).toBe(SOURCE_ID);
    expect(event!.connectorType).toBe('mastodon');
    expect(event!.sourceEventId).toBe('https://mastodon.social/users/test/statuses/123');
    expect(event!.content.textOriginal).toContain('inbox báo giá');
    expect(event!.content.languageHint).toBe('vi');
    expect(event!.platform.parserVersion).toBe(MASTODON_PARSER_VERSION);
    expect(event!.platform.queryTags).toEqual(['mastodon-social']);
    expect(event!.community?.platformId).toBe('mastodon-social');
    expect(event!.author?.username).toBe('test@mastodon.social');
    expect(event!.rawPayload).toMatchObject({ reblog: false, instanceId: 'mastodon-social' });
  });

  it('ignores reblogs when includeReblogs is false', () => {
    const reblog = mapMastodonStatus(
      status({ reblog: status({ content: '<p>Original post</p>' }) }),
      { sourceId: SOURCE_ID, instanceId: 'i', receivedAt: new Date(), includeReblogs: false },
    );
    expect(reblog).toBeNull();
  });

  it('maps reblogged original status when includeReblogs is true', () => {
    const reblog = mapMastodonStatus(
      status({ reblog: status({ content: '<p>Original post cần dev</p>' }) }),
      { sourceId: SOURCE_ID, instanceId: 'i', receivedAt: new Date(), includeReblogs: true },
    );
    expect(reblog).not.toBeNull();
    expect(reblog!.rawPayload).toMatchObject({ reblog: true });
  });

  it('falls back to instance id and status id when uri is missing', () => {
    const event = mapMastodonStatus(status({ uri: '' }), {
      sourceId: SOURCE_ID,
      instanceId: 'mastodon-social',
      receivedAt: new Date(),
      includeReblogs: false,
    });
    expect(event!.sourceEventId).toBe('mastodon-social/123');
  });

  it('strips unsafe URL protocols from canonicalUrl', () => {
    const event = mapMastodonStatus(status({ url: 'javascript:alert(1)' }), {
      sourceId: SOURCE_ID,
      instanceId: 'i',
      receivedAt: new Date(),
      includeReblogs: false,
    });
    expect(event!.content.canonicalUrl).toBe(event!.sourceEventId);
  });
});
