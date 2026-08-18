import type { RawOpportunityEvent } from '@job-radar/contracts';
import type { ThreadsPost } from './threads.types.js';
import { THREADS_PARSER_VERSION } from './threads-query-set.js';

const SAFE_URL_SCHEMES = ['http:', 'https:'];

/** Validate a URL is http(s); malformed/non-http URLs return null. */
export function safePermalink(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (!SAFE_URL_SCHEMES.includes(u.protocol)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export interface MapThreadsPostOptions {
  sourceId: string;
  queryId: string;
  /** Override the received timestamp (mainly for tests). */
  receivedAt?: Date;
}

/**
 * Map a validated Threads post into the canonical RawOpportunityEvent.
 *
 * Terminates at the ingestion boundary: it only produces the canonical event.
 * Scoring, normalization, dedup, persistence and notification are handled by
 * the existing Phase 0 pipeline.
 */
export function mapThreadsPost(
  post: ThreadsPost,
  opts: MapThreadsPostOptions,
): RawOpportunityEvent {
  const now = opts.receivedAt ?? new Date();
  const publishedAt = parseThreadsTimestamp(post.timestamp);
  const permalink = safePermalink(post.permalink);

  const event: RawOpportunityEvent = {
    schemaVersion: 1,
    connectorType: 'threads',
    sourceId: opts.sourceId,
    sourceEventId: post.id,
    connectorReceivedAt: now.toISOString(),
    content: {
      textOriginal: post.text ?? '',
      ...(permalink !== null ? { canonicalUrl: permalink } : {}),
    },
    platform: {
      rawType: post.media_type ?? 'threads',
      queryTags: [opts.queryId],
      parserVersion: THREADS_PARSER_VERSION,
    },
  };

  if (publishedAt !== null) {
    event.sourcePublishedAt = publishedAt.toISOString();
  }

  if (post.username) {
    event.author = { username: post.username };
  }

  // Namespaced platform metadata, kept out of the canonical domain fields.
  const meta: Record<string, unknown> = { queryId: opts.queryId };
  if (post.shortcode) meta['shortcode'] = post.shortcode;
  if (post.media_type) meta['mediaType'] = post.media_type;
  if (post.media_product_type) meta['mediaProductType'] = post.media_product_type;
  if (post.has_replies !== undefined) meta['hasReplies'] = post.has_replies;
  if (post.is_quote_post !== undefined) meta['isQuotePost'] = post.is_quote_post;
  if (post.is_reply !== undefined) meta['isReply'] = post.is_reply;
  if (permalink !== null) meta['permalink'] = permalink;
  event.rawPayload = meta;

  return event;
}

/**
 * Parse a Threads API timestamp.
 *
 * The API returns timestamps like `2023-10-17T05:42:03+0000` (no colon in the
 * offset). Date.parse handles this in modern Node, but we normalize defensively.
 */
export function parseThreadsTimestamp(value: string): Date | null {
  const normalized = value.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const ms = Date.parse(normalized);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms);
}
