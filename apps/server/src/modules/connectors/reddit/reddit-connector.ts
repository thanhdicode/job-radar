import type { Logger } from '@job-radar/observability';
import type { ConnectorHealth, ConnectorState } from '@job-radar/contracts';
import { processOpportunity, type ProcessDeps } from '@job-radar/core';
import type { RedditApiClient, RedditPost, RedditSubredditSource } from './reddit-types.js';
import type { RedditMetrics } from './reddit-metrics.js';
import { setRedditStateGauge } from './reddit-metrics.js';
import { mapRedditPostToRawEvent } from './reddit-mapper.js';

/**
 * Reddit connector orchestrator (official OAuth Data API).
 * Feature-flagged OFF by default per MASTER_PLAN policy — the operator must
 * complete a dated terms review before enabling.
 */

export interface RedditConnectorDeps {
  logger: Logger;
  processDeps: ProcessDeps;
  client: RedditApiClient;
  metrics: RedditMetrics;
  subreddits: RedditSubredditSource[];
  pollIntervalMs: number;
}

export interface RedditConnectorMetrics {
  subredditsPolled: number;
  postsProcessed: number;
  postsDuplicated: number;
  errors: number;
  lastPollAt: string | null;
}

export class RedditConnector {
  private readonly deps: RedditConnectorDeps;
  private readonly seenEventIds = new Set<string>();
  private readonly seenOrder: string[] = [];
  private readonly maxSeen = 50000;

  private state: ConnectorState = 'STARTING';
  private lastSuccessAt: string | null = null;
  private lastErrorAt: string | null = null;
  private lastErrorCategory: string | null = null;
  private metrics: RedditConnectorMetrics = {
    subredditsPolled: 0,
    postsProcessed: 0,
    postsDuplicated: 0,
    errors: 0,
    lastPollAt: null,
  };
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(deps: RedditConnectorDeps) {
    this.deps = deps;
  }

  getState(): ConnectorState {
    return this.state;
  }

  private setState(state: ConnectorState): void {
    this.state = state;
    setRedditStateGauge(this.deps.metrics, state);
  }

  health(): ConnectorHealth {
    return {
      state: this.state,
      sourceId: 'reddit',
      ...(this.lastSuccessAt !== null ? { lastSuccessAt: this.lastSuccessAt } : {}),
      ...(this.lastErrorAt !== null ? { lastErrorAt: this.lastErrorAt } : {}),
      ...(this.lastErrorCategory !== null ? { reasonCode: this.lastErrorCategory } : {}),
    };
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.setState('RUNNING');
    this.deps.logger.info({ subredditCount: this.deps.subreddits.length }, 'reddit connector: starting');

    await this.pollAll();

    this.timer = setInterval(() => {
      void this.pollAll().catch((err) => {
        this.recordError(err);
      });
    }, this.deps.pollIntervalMs);
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.setState('STOPPED');
    this.deps.logger.info('reddit connector: stopped');
  }

  isRunning(): boolean {
    return this.running;
  }

  getMetrics(): RedditConnectorMetrics {
    return { ...this.metrics };
  }

  async pollAll(): Promise<void> {
    for (const subreddit of this.deps.subreddits) {
      if (!subreddit.enabled) continue;
      try {
        await this.pollSubreddit(subreddit);
      } catch (err) {
        this.metrics.errors += 1;
        this.deps.metrics.errorsTotal.labels(subreddit.name, 'fetch').inc();
        this.recordError(err);
      }
    }
    this.metrics.lastPollAt = new Date().toISOString();
    this.deps.metrics.lastPollTimestamp.set(Date.now() / 1000);
    this.recordSuccess();
  }

  private async pollSubreddit(subreddit: RedditSubredditSource): Promise<void> {
    this.metrics.subredditsPolled += 1;
    this.deps.metrics.subredditsPolled.labels(subreddit.name).inc();

    const posts: RedditPost[] = await this.deps.client.fetchPosts(subreddit);
    for (const post of posts) {
      const event = mapRedditPostToRawEvent(post);
      if (this.seenEventIds.has(event.sourceEventId)) {
        this.metrics.postsDuplicated += 1;
        this.deps.metrics.postsDuplicated.labels(subreddit.name).inc();
        continue;
      }

      try {
        await processOpportunity(event, this.deps.processDeps);
        this.markSeen(event.sourceEventId);
        this.metrics.postsProcessed += 1;
        this.deps.metrics.postsProcessed.labels(subreddit.name).inc();
      } catch (err) {
        this.metrics.errors += 1;
        this.deps.metrics.errorsTotal.labels(subreddit.name, 'process').inc();
        this.deps.logger.error(
          { err: err instanceof Error ? err.message : String(err), sourceEventId: event.sourceEventId },
          'reddit post processing failed',
        );
      }
    }
  }

  private markSeen(eventId: string): void {
    this.seenEventIds.add(eventId);
    this.seenOrder.push(eventId);
    if (this.seenOrder.length > this.maxSeen) {
      const evict = this.seenOrder.splice(0, this.seenOrder.length - this.maxSeen);
      for (const id of evict) {
        this.seenEventIds.delete(id);
      }
    }
  }

  private recordSuccess(): void {
    this.lastSuccessAt = new Date().toISOString();
    this.lastErrorAt = null;
    this.lastErrorCategory = null;
    if (this.state === 'DEGRADED' || this.state === 'STARTING' || this.state === 'AUTH_REQUIRED') {
      this.setState('RUNNING');
    }
  }

  private recordError(err: unknown): void {
    this.lastErrorAt = new Date().toISOString();
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('401')) {
      this.lastErrorCategory = 'AUTH_REQUIRED';
      this.setState('AUTH_REQUIRED');
    } else if (message.includes('429')) {
      this.lastErrorCategory = 'RATE_LIMITED';
      this.setState('RATE_LIMITED');
    } else {
      this.lastErrorCategory = 'UNKNOWN';
      if (this.state === 'RUNNING') this.setState('DEGRADED');
    }
    this.deps.logger.warn({ err: message, state: this.state }, 'reddit connector error');
  }
}
