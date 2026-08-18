import type { Logger } from '@job-radar/observability';
import type { RawOpportunityEvent } from '@job-radar/contracts';
import type { RssItem, AtomEntry } from './rss-schemas.js';

/**
 * Maps RSS/Atom feed items into canonical RawOpportunityEvent.
 * Does NOT do scoring, persistence, or notification — that happens in the core pipeline.
 */

const RSS_SOURCE_ID = '00000000-0000-0000-0000-000000000037';

function extractUrlFromAtomLink(link: AtomEntry['link']): string | undefined {
  if (!link) return undefined;
  if (typeof link === 'string') return link;
  return link['@href'];
}

function extractText(rssItem: RssItem): string {
  const parts: string[] = [];
  if (rssItem.title) parts.push(rssItem.title);
  if (rssItem.description && rssItem.description !== rssItem.title) {
    parts.push(stripHtml(rssItem.description));
  }
  return parts.join('\n').trim();
}

function extractAtomText(entry: AtomEntry): string {
  const parts: string[] = [];
  if (entry.title) parts.push(entry.title);
  const body = entry.content ?? entry.summary;
  if (body && body !== entry.title) parts.push(stripHtml(body));
  return parts.join('\n').trim();
}

function stripHtml(html: string): string {
  // Basic HTML tag stripping — feed text is untrusted
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function mapRssItemToRawEvent(
  item: RssItem,
  feedUrl: string,
  feedTitle: string,
  receivedAt: Date = new Date(),
): RawOpportunityEvent {
  const text = extractText(item);
  const sourceEventId = item.guid ?? item.link ?? `${feedUrl}:${item.title}`;
  const publishedAt = item.pubDate ? parseDate(item.pubDate) : undefined;

  return {
    schemaVersion: 1,
    connectorType: 'rss',
    sourceId: RSS_SOURCE_ID,
    sourceEventId: `rss:${sourceEventId}`,
    ...(publishedAt ? { sourcePublishedAt: publishedAt.toISOString() } : {}),
    connectorReceivedAt: receivedAt.toISOString(),
    community: {
      platformId: feedUrl,
      name: feedTitle,
      kind: 'feed',
    },
    content: {
      textOriginal: text,
      ...(item.title ? { title: item.title } : {}),
      ...(item.link ? { canonicalUrl: item.link } : {}),
      openAction: item.link ? { kind: 'url', url: item.link } : { kind: 'none', reasonCode: 'no_link' },
    },
    platform: {
      rawType: 'rss',
      queryTags: ['rss'],
      parserVersion: 'rss-v1',
    },
    rawPayload: {
      feedUrl,
      guid: item.guid,
      pubDate: item.pubDate,
    },
  };
}

export function mapAtomEntryToRawEvent(
  entry: AtomEntry,
  feedUrl: string,
  feedTitle: string,
  receivedAt: Date = new Date(),
): RawOpportunityEvent {
  const text = extractAtomText(entry);
  const url = extractUrlFromAtomLink(entry.link);
  const sourceEventId = entry.id;
  const publishedAt = entry.published ? parseDate(entry.published) : entry.updated ? parseDate(entry.updated) : undefined;

  return {
    schemaVersion: 1,
    connectorType: 'rss',
    sourceId: RSS_SOURCE_ID,
    sourceEventId: `rss:${sourceEventId}`,
    ...(publishedAt ? { sourcePublishedAt: publishedAt.toISOString() } : {}),
    connectorReceivedAt: receivedAt.toISOString(),
    community: {
      platformId: feedUrl,
      name: feedTitle,
      kind: 'feed',
    },
    content: {
      textOriginal: text,
      ...(entry.title ? { title: entry.title } : {}),
      ...(url ? { canonicalUrl: url } : {}),
      openAction: url ? { kind: 'url', url } : { kind: 'none', reasonCode: 'no_link' },
    },
    platform: {
      rawType: 'atom',
      queryTags: ['rss', 'atom'],
      parserVersion: 'atom-v1',
    },
    rawPayload: {
      feedUrl,
      entryId: entry.id,
      published: entry.published,
      updated: entry.updated,
    },
  };
}

function parseDate(dateStr: string): Date | undefined {
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? undefined : d;
}

export interface RssMapperDeps {
  logger: Logger;
}

export class RssMapper {
  constructor(private readonly deps: RssMapperDeps) {}

  mapRssItem(item: RssItem, feedUrl: string, feedTitle: string): RawOpportunityEvent {
    return mapRssItemToRawEvent(item, feedUrl, feedTitle);
  }

  mapAtomEntry(entry: AtomEntry, feedUrl: string, feedTitle: string): RawOpportunityEvent {
    return mapAtomEntryToRawEvent(entry, feedUrl, feedTitle);
  }
}
