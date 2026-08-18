import type { Logger } from '@job-radar/observability';
import type { RawOpportunityEvent } from '@job-radar/contracts';
import type { ProcessDeps } from '@job-radar/core';
import { processOpportunity } from '@job-radar/core';
import type { RssFeedConfig } from './rss-schemas.js';
import { rssFeedSchema, atomFeedSchema } from './rss-schemas.js';
import { RssFeedClient, parseXml, type FeedCheckpoint } from './rss-feed-client.js';
import { mapRssItemToRawEvent, mapAtomEntryToRawEvent } from './rss-mapper.js';

/**
 * RSS/Atom connector — polls approved public feeds using conditional GET.
 * Does NOT do independent scoring, persistence, or notification.
 * Routes all events through processOpportunity.
 */

export interface RssConnectorDeps {
  logger: Logger;
  processDeps: ProcessDeps;
  feeds: RssFeedConfig[];
  pollIntervalMs: number;
}

export interface RssConnectorMetrics {
  feedsPolled: number;
  itemsProcessed: number;
  itemsDuplicated: number;
  errors: number;
  notModified: number;
  lastPollAt: string | null;
}

export class RssConnector {
  private readonly client: RssFeedClient;
  private readonly checkpoints = new Map<string, FeedCheckpoint>();
  private metrics: RssConnectorMetrics = {
    feedsPolled: 0,
    itemsProcessed: 0,
    itemsDuplicated: 0,
    errors: 0,
    notModified: 0,
    lastPollAt: null,
  };
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(private readonly deps: RssConnectorDeps) {
    this.client = new RssFeedClient(deps.logger);
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.deps.logger.info({ feedCount: this.deps.feeds.length }, 'rss connector: starting');
    // Initial poll
    await this.pollAll();
    // Schedule periodic polls
    this.timer = setInterval(() => {
      void this.pollAll().catch((err) => {
        this.deps.logger.error({ err: err instanceof Error ? err.message : String(err) }, 'rss poll error');
      });
    }, this.deps.pollIntervalMs);
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.deps.logger.info('rss connector: stopped');
  }

  isRunning(): boolean {
    return this.running;
  }

  getMetrics(): RssConnectorMetrics {
    return { ...this.metrics };
  }

  async pollAll(): Promise<void> {
    for (const feed of this.deps.feeds) {
      if (!feed.enabled) continue;
      try {
        await this.pollFeed(feed);
      } catch (err) {
        this.metrics.errors += 1;
        this.deps.logger.error(
          { err: err instanceof Error ? err.message : String(err), feedId: feed.feedId, url: feed.url },
          'rss feed poll failed',
        );
      }
    }
    this.metrics.lastPollAt = new Date().toISOString();
  }

  async pollFeed(feed: RssFeedConfig): Promise<number> {
    this.metrics.feedsPolled += 1;
    const checkpoint = this.checkpoints.get(feed.feedId) ?? null;
    const result = await this.client.fetchFeed(feed.url, checkpoint);

    if (result.notModified) {
      this.metrics.notModified += 1;
      return 0;
    }

    // Update checkpoint
    this.checkpoints.set(feed.feedId, {
      etag: result.etag,
      lastModified: result.lastModified,
      lastPubDate: checkpoint?.lastPubDate ?? null,
    });

    // Parse XML and validate
    const obj = parseXml(result.body);

    // Try RSS first, then Atom
    let events: RawOpportunityEvent[] = [];
    const rssParsed = rssFeedSchema.safeParse(obj);
    if (rssParsed.success) {
      const channel = rssParsed.data.rss.channel;
      events = channel.item.map((item) =>
        mapRssItemToRawEvent(item, feed.url, channel.title),
      );
    } else {
      const atomParsed = atomFeedSchema.safeParse(obj);
      if (atomParsed.success) {
        const feedData = atomParsed.data.feed;
        events = feedData.entry.map((entry) =>
          mapAtomEntryToRawEvent(entry, feed.url, feedData.title),
        );
      } else {
        throw new Error(`Feed did not match RSS or Atom schema: ${feed.url}`);
      }
    }

    // Filter out items already seen (by sourceEventId)
    const cp = this.checkpoints.get(feed.feedId)!;
    let processed = 0;
    for (const event of events) {
      // Skip items older than lastPubDate
      if (cp.lastPubDate && event.sourcePublishedAt && event.sourcePublishedAt <= cp.lastPubDate) {
        this.metrics.itemsDuplicated += 1;
        continue;
      }
      try {
        await processOpportunity(event, this.deps.processDeps);
        processed += 1;
        this.metrics.itemsProcessed += 1;
      } catch (err) {
        this.metrics.errors += 1;
        this.deps.logger.error(
          { err: err instanceof Error ? err.message : String(err), sourceEventId: event.sourceEventId },
          'rss item processing failed',
        );
      }
    }

    // Update lastPubDate
    if (events.length > 0) {
      const latest = events
        .map((e) => e.sourcePublishedAt)
        .filter((d): d is string => d !== undefined)
        .sort()
        .pop();
      if (latest && (!cp.lastPubDate || latest > cp.lastPubDate)) {
        cp.lastPubDate = latest;
      }
    }

    return processed;
  }
}
