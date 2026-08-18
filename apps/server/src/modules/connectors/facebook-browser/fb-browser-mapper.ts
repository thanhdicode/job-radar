import type { RawOpportunityEvent, ConnectorType } from '@job-radar/contracts';
import type { MatchedJobData } from './fb-browser-schemas.js';

export const FB_BROWSER_PARSER_VERSION = 'fb-browser-v1';
export const FB_BROWSER_CONNECTOR_TYPE: ConnectorType = 'facebook_browser';

export interface MapFbPostOptions {
  sourceId: string;
  receivedAt: Date;
}

/**
 * Map a Facebook crawler matched job to the canonical RawOpportunityEvent.
 *
 * The crawler already pre-filters with keyword matching, but the Node.js
 * pipeline re-runs FastScore for final scoring and dedup.
 */
export function mapFbPost(
  job: MatchedJobData,
  opts: MapFbPostOptions,
): RawOpportunityEvent {
  const post = job.post;
  const sourceEventId = `${post.group_id}:${post.post_id}`;

  const content: RawOpportunityEvent['content'] = {
    textOriginal: post.text,
    languageHint: job.locale === 'vi' ? 'vi' : 'en',
  };

  if (post.post_url) {
    content.canonicalUrl = post.post_url;
    content.openAction = { kind: 'url', url: post.post_url };
  } else {
    content.openAction = { kind: 'none', reasonCode: 'NO_POST_URL' };
  }

  const community: RawOpportunityEvent['community'] = {
    platformId: post.group_id,
    kind: 'group',
  };
  if (post.group_name) {
    community.name = post.group_name;
  }

  const event: RawOpportunityEvent = {
    schemaVersion: 1,
    connectorType: FB_BROWSER_CONNECTOR_TYPE,
    sourceId: opts.sourceId,
    sourceEventId,
    connectorReceivedAt: opts.receivedAt.toISOString(),
    content,
    community,
    platform: {
      rawType: 'facebook_group_post',
      queryTags: job.matched_keywords.map((k) => k.keyword),
      parserVersion: FB_BROWSER_PARSER_VERSION,
    },
  };

  if (post.author_name || post.author_profile_url) {
    const author: RawOpportunityEvent['author'] = {};
    if (post.author_name) {
      author.username = post.author_name;
      author.displayName = post.author_name;
    }
    if (post.author_profile_url) {
      author.platformId = post.author_profile_url;
    }
    event.author = author;
  }

  if (post.timestamp) {
    event.sourcePublishedAt = post.timestamp;
  }

  return event;
}
