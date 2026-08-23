import type { RawOpportunityEvent } from '@job-radar/contracts';
import type { RedditPost } from './reddit-types.js';

/**
 * Maps Reddit posts into the canonical RawOpportunityEvent.
 * Pure mapping — scoring, persistence, notification happen in the core
 * pipeline via processOpportunity.
 */

export const REDDIT_PARSER_VERSION = 'reddit-v1.0.0';

/** Matches the seeded Reddit source row (migration 015). */
export const REDDIT_SOURCE_ID = '00000000-0000-0000-0000-000000000038';

export function mapRedditPostToRawEvent(post: RedditPost, receivedAt: Date = new Date()): RawOpportunityEvent {
  const textParts: string[] = [post.title];
  if (post.body) textParts.push(post.body);
  const textOriginal = textParts.join('\n\n').trim();

  return {
    schemaVersion: 1,
    connectorType: 'reddit',
    sourceId: REDDIT_SOURCE_ID,
    sourceEventId: `reddit:${post.externalId}`,
    ...(post.publishedAt ? { sourcePublishedAt: post.publishedAt } : {}),
    connectorReceivedAt: receivedAt.toISOString(),
    ...(post.author
      ? {
          author: {
            platformId: post.author,
            username: post.author,
          },
        }
      : {}),
    community: {
      platformId: `r/${post.subreddit}`,
      name: `r/${post.subreddit}`,
      kind: 'group',
    },
    content: {
      textOriginal,
      title: post.title,
      canonicalUrl: post.permalink,
      openAction: { kind: 'url', url: post.permalink },
    },
    platform: {
      rawType: 'reddit_post',
      queryTags: ['reddit', `r/${post.subreddit}`, ...(post.flair ? [post.flair] : [])].slice(0, 12),
      parserVersion: REDDIT_PARSER_VERSION,
    },
    rawPayload: {
      subreddit: post.subreddit,
      externalId: post.externalId,
      ...(post.flair ? { flair: post.flair } : {}),
    },
  };
}
