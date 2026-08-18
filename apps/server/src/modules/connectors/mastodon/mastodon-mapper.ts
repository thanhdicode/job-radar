import type { RawOpportunityEvent } from '@job-radar/contracts';
import { htmlToPlainText } from './mastodon-html.js';
import type { MastodonStatus } from './mastodon-types.js';

export const MASTODON_PARSER_VERSION = 'mastodon-stream-v1.0.0';

const SAFE_URL_SCHEMES = ['http:', 'https:'];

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

export interface MapMastodonStatusOptions {
  sourceId: string;
  instanceId: string;
  receivedAt: Date;
  includeReblogs: boolean;
}

interface MappedStatus {
  status: MastodonStatus;
  isReblog: boolean;
}

function resolveStatus(
  status: MastodonStatus,
  includeReblogs: boolean,
): MappedStatus | null {
  if (status.reblog && typeof status.reblog === 'object') {
    if (!includeReblogs) return null;
    const original = status.reblog as MastodonStatus;
    return { status: original, isReblog: true };
  }
  return { status, isReblog: false };
}

/**
 * Map a Mastodon streaming status to the canonical RawOpportunityEvent.
 *
 * - Strips HTML to plain text before FastScore/Telegram.
 * - Uses the authoritative `uri` as sourceEventId for cross-instance dedup.
 * - Falls back to `instanceId + '/' + id` when `uri` is unavailable.
 */
export function mapMastodonStatus(
  rawStatus: MastodonStatus,
  opts: MapMastodonStatusOptions,
): RawOpportunityEvent | null {
  const resolved = resolveStatus(rawStatus, opts.includeReblogs);
  if (!resolved) return null;

  const status = resolved.status;
  const sourceEventId = status.uri || `${opts.instanceId}/${status.id}`;
  const plainText = htmlToPlainText(status.content);
  const createdAt = parseMastodonTimestamp(status.created_at);
  const canonicalUrl = safeUrl(status.url) ?? status.uri;

  const author: RawOpportunityEvent['author'] = {};
  if (status.account) {
    if (status.account.id) author.platformId = status.account.id;
    const username = status.account.acct ?? status.account.username;
    if (username) author.username = username;
    if (status.account.display_name) author.displayName = status.account.display_name;
  }

  const event: RawOpportunityEvent = {
    schemaVersion: 1,
    connectorType: 'mastodon',
    sourceId: opts.sourceId,
    sourceEventId,
    connectorReceivedAt: opts.receivedAt.toISOString(),
    content: {
      textOriginal: plainText,
      canonicalUrl,
      ...(status.language ? { languageHint: status.language } : {}),
    },
    platform: {
      rawType: status.visibility ?? 'public',
      queryTags: [opts.instanceId],
      parserVersion: MASTODON_PARSER_VERSION,
    },
    ...(Object.keys(author).length > 0 ? { author } : {}),
    community: {
      platformId: opts.instanceId,
      kind: 'instance',
    },
    rawPayload: {
      instanceId: opts.instanceId,
      statusId: status.id,
      reblog: resolved.isReblog,
      tags: status.tags.map((t) => t.name),
      visibility: status.visibility,
    },
  };

  if (createdAt !== null) {
    event.sourcePublishedAt = createdAt.toISOString();
  }

  return event;
}

function parseMastodonTimestamp(value: string): Date | null {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms);
}
