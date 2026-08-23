import { describe, it, expect } from 'vitest';
import { mapRedditPostToRawEvent } from './reddit-mapper.js';
import type { RedditPost } from './reddit-types.js';

const FIXED_NOW = new Date('2026-01-15T10:00:00.000Z');

function makePost(overrides: Partial<RedditPost> = {}): RedditPost {
  const base: RedditPost = {
    externalId: 'abc123',
    title: '[Hiring] Looking for a freelance web developer',
    body: 'Need someone to build a landing page for my shop. Budget $800. DM me.',
    author: 'vn_buyer_42',
    permalink: 'https://www.reddit.com/r/forhire/comments/abc123/hiring_looking/',
    publishedAt: '2026-01-15T09:30:00.000Z',
    subreddit: 'forhire',
    flair: 'Hiring',
    source: { name: 'forhire', enabled: true },
  };
  return { ...base, ...overrides };
}

describe('reddit-mapper', () => {
  it('maps a full post with author and community', () => {
    const event = mapRedditPostToRawEvent(makePost(), FIXED_NOW);
    expect(event.connectorType).toBe('reddit');
    expect(event.sourceId).toBe('00000000-0000-0000-0000-000000000038');
    expect(event.sourceEventId).toBe('reddit:abc123');
    expect(event.author?.username).toBe('vn_buyer_42');
    expect(event.community).toEqual({
      platformId: 'r/forhire',
      name: 'r/forhire',
      kind: 'group',
    });
    expect(event.content.textOriginal).toContain('[Hiring]');
    expect(event.content.canonicalUrl).toContain('/comments/abc123/');
    expect(event.platform.queryTags).toEqual(['reddit', 'r/forhire', 'Hiring']);
  });

  it('omits optional fields when absent', () => {
    const post = makePost();
    delete (post as Partial<RedditPost>).author;
    delete (post as Partial<RedditPost>).publishedAt;
    delete (post as Partial<RedditPost>).flair;
    const event = mapRedditPostToRawEvent(post, FIXED_NOW);
    expect(event.author).toBeUndefined();
    expect(event.sourcePublishedAt).toBeUndefined();
    expect(event.platform.queryTags).toEqual(['reddit', 'r/forhire']);
  });
});
