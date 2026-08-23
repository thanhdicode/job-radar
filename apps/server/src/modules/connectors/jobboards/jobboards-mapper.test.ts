import { describe, it, expect } from 'vitest';
import { mapJobBoardPostToRawEvent } from './jobboards-mapper.js';
import type { JobBoardPost } from './jobboards-types.js';

const FIXED_NOW = new Date('2026-01-15T10:00:00.000Z');

function makePost(overrides: Partial<JobBoardPost> = {}): JobBoardPost {
  const base: JobBoardPost = {
    provider: 'remotive',
    externalId: 'rem-123',
    title: 'Senior React Developer - Contract',
    url: 'https://remotive.com/jobs/rem-123',
    company: 'Acme Corp',
    location: 'Remote',
    description: 'Looking for a contractor to build a dashboard with React and TypeScript.',
    publishedAt: '2026-01-15T09:00:00.000Z',
    tags: ['react', 'typescript'],
    source: { provider: 'remotive', enabled: true },
  };
  return { ...base, ...overrides };
}

describe('jobboards-mapper', () => {
  it('maps a full Remotive post', () => {
    const event = mapJobBoardPostToRawEvent(makePost(), FIXED_NOW);
    expect(event.connectorType).toBe('jobboard');
    expect(event.sourceId).toBe('00000000-0000-0000-0000-000000000039');
    expect(event.sourceEventId).toBe('jobboard:remotive:rem-123');
    expect(event.sourcePublishedAt).toBe('2026-01-15T09:00:00.000Z');
    expect(event.connectorReceivedAt).toBe(FIXED_NOW.toISOString());
    expect(event.author?.platformId).toBe('Acme Corp');
    expect(event.community?.kind).toBe('feed');
    expect(event.content.title).toContain('React');
    expect(event.content.canonicalUrl).toBe('https://remotive.com/jobs/rem-123');
    expect(event.content.openAction).toEqual({ kind: 'url', url: 'https://remotive.com/jobs/rem-123' });
    expect(event.content.textOriginal).toContain('Looking for a contractor');
    expect(event.content.textOriginal).toContain('Tags: react, typescript');
  });

  it('maps RemoteOK post with correct provider naming', () => {
    const event = mapJobBoardPostToRawEvent(
      makePost({ provider: 'remoteok', externalId: 'rok-9' }),
      FIXED_NOW,
    );
    expect(event.sourceEventId).toBe('jobboard:remoteok:rok-9');
    expect(event.community?.name).toBe('RemoteOK');
    expect(event.platform.rawType).toBe('remoteok');
  });

  it('maps HackerNews post without company/optional fields', () => {
    const post = makePost({
      provider: 'hackernews',
      externalId: 'hn-42',
      url: 'https://news.ycombinator.com/item?id=hn-42',
      tags: ['hackernews'],
    });
    delete (post as Partial<JobBoardPost>).company;
    delete (post as Partial<JobBoardPost>).location;
    const event = mapJobBoardPostToRawEvent(post, FIXED_NOW);
    expect(event.sourceEventId).toBe('jobboard:hackernews:hn-42');
    expect(event.community?.name).toBe('Hacker News (Who is Hiring)');
    expect(event.author).toBeUndefined();
  });

  it('omits sourcePublishedAt when not provided', () => {
    const post = makePost();
    delete (post as Partial<JobBoardPost>).publishedAt;
    const event = mapJobBoardPostToRawEvent(post, FIXED_NOW);
    expect(event.sourcePublishedAt).toBeUndefined();
  });

  it('produces deterministic sourceEventIds for dedup stability', () => {
    const e1 = mapJobBoardPostToRawEvent(makePost(), FIXED_NOW);
    const e2 = mapJobBoardPostToRawEvent(makePost(), new Date('2026-02-01T00:00:00.000Z'));
    expect(e1.sourceEventId).toBe(e2.sourceEventId);
  });
});
