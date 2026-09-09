import { describe, it, expect } from 'vitest';
import { mapFbPost, canonicalizeFacebookPostUrl, FB_BROWSER_CONNECTOR_TYPE, FB_BROWSER_PARSER_VERSION } from './fb-browser-mapper.js';
import type { MatchedJobData } from './fb-browser-schemas.js';

function makeMatchedJob(overrides: Partial<MatchedJobData> = {}): MatchedJobData {
  return {
    post: {
      post_id: '123456',
      group_id: 'test_group',
      group_name: 'Test FB Group',
      author_name: 'John Doe',
      author_profile_url: 'https://www.facebook.com/john.doe',
      text: 'Looking for developer to build a React website',
      post_url: 'https://www.facebook.com/groups/test_group/posts/123456',
      timestamp: '2024-01-15T10:30:00.000Z',
      images: [],
    },
    matched_keywords: [
      { keyword: 'looking for developer', category: 'buyer_intent', locale: 'en' },
      { keyword: 'website', category: 'service_skills', locale: 'en' },
    ],
    buyer_intent_score: 55,
    locale: 'en',
    ...overrides,
  };
}

describe('mapFbPost', () => {
  it('maps a matched job to RawOpportunityEvent with correct connector type', () => {
    const job = makeMatchedJob();
    const event = mapFbPost(job, {
      sourceId: 'facebook_browser',
      receivedAt: new Date('2024-01-15T10:31:00.000Z'),
    });

    expect(event.schemaVersion).toBe(1);
    expect(event.connectorType).toBe(FB_BROWSER_CONNECTOR_TYPE);
    expect(event.connectorType).toBe('facebook_browser');
    expect(event.sourceId).toBe('facebook_browser');
    expect(event.sourceEventId).toBe('test_group:123456');
  });

  it('sets community kind to group with platformId and name', () => {
    const job = makeMatchedJob();
    const event = mapFbPost(job, {
      sourceId: 'facebook_browser',
      receivedAt: new Date(),
    });

    expect(event.community?.kind).toBe('group');
    expect(event.community?.platformId).toBe('test_group');
    expect(event.community?.name).toBe('Test FB Group');
  });

  it('sets canonicalUrl and openAction when post_url is present', () => {
    const job = makeMatchedJob();
    const event = mapFbPost(job, {
      sourceId: 'facebook_browser',
      receivedAt: new Date(),
    });

    expect(event.content.canonicalUrl).toBe('https://www.facebook.com/groups/test_group/posts/123456');
    expect(event.content.openAction?.kind).toBe('url');
  });

  it('sets openAction to none when post_url is missing', () => {
    const job = makeMatchedJob({
      post: {
        ...makeMatchedJob().post,
        post_url: undefined,
      },
    });
    const event = mapFbPost(job, {
      sourceId: 'facebook_browser',
      receivedAt: new Date(),
    });

    expect(event.content.canonicalUrl).toBeUndefined();
    expect(event.content.openAction?.kind).toBe('none');
  });

  it('maps author info when present', () => {
    const job = makeMatchedJob();
    const event = mapFbPost(job, {
      sourceId: 'facebook_browser',
      receivedAt: new Date(),
    });

    expect(event.author?.username).toBe('John Doe');
    expect(event.author?.displayName).toBe('John Doe');
    expect(event.author?.platformId).toBe('https://www.facebook.com/john.doe');
  });

  it('omits author when neither author_name nor author_profile_url present', () => {
    const job = makeMatchedJob({
      post: {
        ...makeMatchedJob().post,
        author_name: undefined,
        author_profile_url: undefined,
      },
    });
    const event = mapFbPost(job, {
      sourceId: 'facebook_browser',
      receivedAt: new Date(),
    });

    expect(event.author).toBeUndefined();
  });

  it('sets languageHint based on locale', () => {
    const viJob = makeMatchedJob({ locale: 'vi' });
    const viEvent = mapFbPost(viJob, {
      sourceId: 'facebook_browser',
      receivedAt: new Date(),
    });
    expect(viEvent.content.languageHint).toBe('vi');

    const enJob = makeMatchedJob({ locale: 'en' });
    const enEvent = mapFbPost(enJob, {
      sourceId: 'facebook_browser',
      receivedAt: new Date(),
    });
    expect(enEvent.content.languageHint).toBe('en');
  });

  it('sets sourcePublishedAt from timestamp', () => {
    const job = makeMatchedJob();
    const event = mapFbPost(job, {
      sourceId: 'facebook_browser',
      receivedAt: new Date('2024-01-15T10:31:00.000Z'),
    });

    expect(event.sourcePublishedAt).toBe('2024-01-15T10:30:00.000Z');
  });

  it('sets platform fields correctly', () => {
    const job = makeMatchedJob();
    const event = mapFbPost(job, {
      sourceId: 'facebook_browser',
      receivedAt: new Date(),
    });

    expect(event.platform.rawType).toBe('facebook_group_post');
    expect(event.platform.parserVersion).toBe(FB_BROWSER_PARSER_VERSION);
    expect(event.platform.queryTags).toEqual(['looking for developer', 'website']);
  });

  it('omits community.name when group_name is undefined', () => {
    const job = makeMatchedJob({
      post: {
        ...makeMatchedJob().post,
        group_name: undefined,
      },
    });
    const event = mapFbPost(job, {
      sourceId: 'facebook_browser',
      receivedAt: new Date(),
    });

    expect(event.community?.name).toBeUndefined();
    expect(event.community?.platformId).toBe('test_group');
  });

  it('removes Facebook tracking query parameters from source links', () => {
    expect(canonicalizeFacebookPostUrl('https://www.facebook.com/groups/g/posts/123/?__cft__=token#comment')).toBe(
      'https://www.facebook.com/groups/g/posts/123/',
    );
  });
});
