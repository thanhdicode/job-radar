import type { RawOpportunityEvent } from '@job-radar/contracts';
import type { BlueskyPostEvent } from './bluesky.types.js';

export const BLUESKY_PARSER_VERSION = 'bluesky-jetstream-v1.0.0';

const SAFE_URL_SCHEMES = ['http:', 'https:'];

function atUri(did: string, collection: string, rkey: string): string {
  return `at://${did}/${collection}/${rkey}`;
}

function bskyAppUrl(did: string, rkey: string): string | null {
  if (!did.startsWith('did:')) return null;
  const handleOrDid = encodeURIComponent(did);
  const safeRkey = encodeURIComponent(rkey);
  return `https://bsky.app/profile/${handleOrDid}/post/${safeRkey}`;
}

function safeUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (!SAFE_URL_SCHEMES.includes(u.protocol)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export interface MapBlueskyPostOptions {
  sourceId: string;
  endpointId: string;
  receivedAt: Date;
}

/**
 * Map a validated Bluesky Jetstream post into the canonical RawOpportunityEvent.
 *
 * Preserves the authoritative AT URI and falls back to a safe browser URL. The
 * mapping is pure and never performs network calls.
 */
export function mapBlueskyPost(
  post: BlueskyPostEvent,
  opts: MapBlueskyPostOptions,
): RawOpportunityEvent {
  const at = atUri(post.did, 'app.bsky.feed.post', post.rkey);
  const browserUrl = bskyAppUrl(post.did, post.rkey);
  const canonicalUrl = safeUrl(browserUrl ?? undefined) ?? at;

  const event: RawOpportunityEvent = {
    schemaVersion: 1,
    connectorType: 'bluesky',
    sourceId: opts.sourceId,
    sourceEventId: at,
    connectorReceivedAt: opts.receivedAt.toISOString(),
    content: {
      textOriginal: post.text,
      ...(post.langs && post.langs.length > 0 ? { languageHint: post.langs[0] } : {}),
      ...(canonicalUrl ? { canonicalUrl } : {}),
    },
    platform: {
      rawType: 'app.bsky.feed.post',
      queryTags: [opts.endpointId],
      parserVersion: BLUESKY_PARSER_VERSION,
    },
    author: {
      platformId: post.did,
    },
    community: {
      platformId: opts.endpointId,
      kind: 'feed',
    },
    rawPayload: {
      atUri: at,
      did: post.did,
      rkey: post.rkey,
      ...(post.cid ? { cid: post.cid } : {}),
      endpointId: opts.endpointId,
      timeUs: post.timeUs,
      langs: post.langs,
    },
  };

  if (post.createdAt) {
    const published = Date.parse(post.createdAt);
    if (Number.isFinite(published)) {
      event.sourcePublishedAt = new Date(published).toISOString();
    }
  }

  return event;
}
