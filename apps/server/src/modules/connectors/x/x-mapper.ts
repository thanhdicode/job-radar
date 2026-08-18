import type { RawOpportunityEvent } from '@job-radar/contracts';
import type { XStreamEvent, XUser } from './x-types.js';
import { X_PARSER_VERSION } from './x-types.js';

export interface XMapContext {
  sourceId: string;
  receivedAt: Date;
}

const USERNAME_RE = /^[A-Za-z0-9_]{1,15}$/;

export function canonicalXSourceEventId(event: XStreamEvent): string {
  const history = event.data.edit_history_tweet_ids;
  if (history && history.length > 0) {
    return history[0]!;
  }
  return event.data.id;
}

export function mapXEvent(event: XStreamEvent, ctx: XMapContext): RawOpportunityEvent {
  const user = findAuthor(event);
  const canonicalUrl = user?.username ? buildXPermalink(user.username, event.data.id) : undefined;
  const matchingRuleTags = event.matching_rules?.map((r) => r.tag) ?? [];
  const matchingRuleIds = event.matching_rules?.map((r) => r.id) ?? [];
  const metadata = {
    matchingRuleIds,
    matchingRuleTags,
    conversationId: event.data.conversation_id,
    editHistoryTweetIds: event.data.edit_history_tweet_ids,
    deliveredPostId: event.data.id,
  };

  return {
    schemaVersion: 1,
    connectorType: 'x',
    sourceId: ctx.sourceId,
    sourceEventId: canonicalXSourceEventId(event),
    ...(event.data.created_at ? { sourcePublishedAt: event.data.created_at } : {}),
    connectorReceivedAt: ctx.receivedAt.toISOString(),
    ...(event.data.author_id || user
      ? {
          author: {
            ...(event.data.author_id ? { platformId: event.data.author_id } : {}),
            ...(user?.username ? { username: user.username } : {}),
            ...(user?.name ? { displayName: user.name } : {}),
          },
        }
      : {}),
    content: {
      textOriginal: event.data.text,
      ...(event.data.lang ? { languageHint: event.data.lang } : {}),
      ...(canonicalUrl ? { canonicalUrl, openAction: { kind: 'url' as const, url: canonicalUrl } } : {}),
    },
    platform: {
      rawType: 'tweet',
      queryTags: matchingRuleTags,
      parserVersion: X_PARSER_VERSION,
    },
    rawPayload: metadata,
  };
}

export function buildXPermalink(username: string, postId: string): string | undefined {
  if (!USERNAME_RE.test(username) || !/^\d+$/.test(postId)) return undefined;
  const url = new URL(`https://x.com/${username}/status/${postId}`);
  return url.toString();
}

function findAuthor(event: XStreamEvent): XUser | undefined {
  const authorId = event.data.author_id;
  if (!authorId) return undefined;
  return event.includes?.users?.find((u) => u.id === authorId);
}

