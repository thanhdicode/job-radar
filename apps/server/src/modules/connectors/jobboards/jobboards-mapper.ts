import type { RawOpportunityEvent } from '@job-radar/contracts';
import type { JobBoardPost } from './jobboards-types.js';

/**
 * Maps normalized job board posts into the canonical RawOpportunityEvent.
 * Pure mapping — scoring, persistence, and notification happen in the core
 * pipeline via processOpportunity.
 */

export const JOBBOARDS_PARSER_VERSION = 'jobboards-v1.0.0';

/** Deterministic UUIDv5-style namespace for the seeded jobboard source row. */
export const JOBBOARD_SOURCE_ID = '00000000-0000-0000-0000-000000000039';

export function mapJobBoardPostToRawEvent(post: JobBoardPost, receivedAt: Date = new Date()): RawOpportunityEvent {
  const textParts: string[] = [post.title];
  if (post.company) textParts.push(`Company: ${post.company}`);
  if (post.location) textParts.push(`Location: ${post.location}`);
  if (post.tags.length > 0) textParts.push(`Tags: ${post.tags.join(', ')}`);
  if (post.description) textParts.push(post.description);
  const textOriginal = textParts.join('\n\n').trim();

  return {
    schemaVersion: 1,
    connectorType: 'jobboard',
    sourceId: JOBBOARD_SOURCE_ID,
    sourceEventId: `jobboard:${post.provider}:${post.externalId}`,
    ...(post.publishedAt ? { sourcePublishedAt: post.publishedAt } : {}),
    connectorReceivedAt: receivedAt.toISOString(),
    ...(post.company
      ? {
          author: {
            platformId: post.company,
            displayName: post.company,
          },
        }
      : {}),
    community: {
      platformId: post.provider,
      name: providerDisplayName(post.provider),
      kind: 'feed',
    },
    content: {
      textOriginal,
      title: post.title,
      canonicalUrl: post.url,
      openAction: { kind: 'url', url: post.url },
    },
    platform: {
      rawType: post.provider,
      queryTags: ['jobboard', post.provider, ...post.tags].slice(0, 12),
      parserVersion: JOBBOARDS_PARSER_VERSION,
    },
    rawPayload: {
      provider: post.provider,
      externalId: post.externalId,
      ...(post.publishedAt ? { publishedAt: post.publishedAt } : {}),
    },
  };
}

function providerDisplayName(provider: JobBoardPost['provider']): string {
  switch (provider) {
    case 'remotive':
      return 'Remotive Remote Jobs';
    case 'remoteok':
      return 'RemoteOK';
    case 'hackernews':
      return 'Hacker News (Who is Hiring)';
    case 'jobicy':
      return 'Jobicy Remote Jobs';
    case 'himalayas':
      return 'Himalayas App';
    case 'themuse':
      return 'The Muse';
    case 'workingnomads':
      return 'Working Nomads';
    case 'smartrecruiters':
      return 'SmartRecruiters Boards';
    case 'workable':
      return 'Workable Boards';
    case 'landingjobs':
      return 'Landing.jobs';
    case 'mycareersfuture':
      return 'MyCareersFuture SG';
  }
}
