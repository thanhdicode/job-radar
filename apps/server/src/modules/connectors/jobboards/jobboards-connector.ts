import type { Logger } from '@job-radar/observability';
import type { ConnectorHealth, ConnectorState } from '@job-radar/contracts';
import { processOpportunity, type ProcessDeps } from '@job-radar/core';
import type { JobBoardPost, JobBoardSource, JobBoardApiClient } from './jobboards-types.js';
import type { JobBoardsMetrics } from './jobboards-metrics.js';
import { setJobBoardsStateGauge } from './jobboards-metrics.js';
import { mapJobBoardPostToRawEvent } from './jobboards-mapper.js';

/**
 * Job board connector orchestrator.
 *
 * Polls configured public job board sources at a configurable interval,
 * deduplicates by sourceEventId, and routes each post through
 * processOpportunity. Does NOT do independent scoring, persistence, or
 * notification — that happens in the core pipeline.
 */

export interface JobBoardsConnectorDeps {
  logger: Logger;
  processDeps: ProcessDeps;
  client: JobBoardApiClient;
  metrics: JobBoardsMetrics;
  sources: JobBoardSource[];
  pollIntervalMs: number;
}

export interface JobBoardsConnectorMetrics {
  sourcesPolled: number;
  postsProcessed: number;
  postsDuplicated: number;
  errors: number;
  lastPollAt: string | null;
}

export class JobBoardsConnector {
  private readonly deps: JobBoardsConnectorDeps;
  private readonly seenEventIds = new Set<string>();
  private readonly seenOrder: string[] = [];
  private readonly maxSeen = 50000;

  private state: ConnectorState = 'STARTING';
  private lastSuccessAt: string | null = null;
  private lastErrorAt: string | null = null;
  private lastErrorCategory: string | null = null;
  private metrics: JobBoardsConnectorMetrics = {
    sourcesPolled: 0,
    postsProcessed: 0,
    postsDuplicated: 0,
    errors: 0,
    lastPollAt: null,
  };
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(deps: JobBoardsConnectorDeps) {
    this.deps = deps;
  }

  getState(): ConnectorState {
    return this.state;
  }

  private setState(state: ConnectorState): void {
    this.state = state;
    setJobBoardsStateGauge(this.deps.metrics, state);
  }

  health(): ConnectorHealth {
    return {
      state: this.state,
      sourceId: 'jobboard',
      ...(this.lastSuccessAt !== null ? { lastSuccessAt: this.lastSuccessAt } : {}),
      ...(this.lastErrorAt !== null ? { lastErrorAt: this.lastErrorAt } : {}),
      ...(this.lastErrorCategory !== null ? { reasonCode: this.lastErrorCategory } : {}),
    };
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.setState('RUNNING');
    this.deps.logger.info({ sourceCount: this.deps.sources.length }, 'jobboards connector: starting');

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
    this.deps.logger.info('jobboards connector: stopped');
  }

  isRunning(): boolean {
    return this.running;
  }

  getMetrics(): JobBoardsConnectorMetrics {
    return { ...this.metrics };
  }

  async pollAll(): Promise<void> {
    for (const source of this.deps.sources) {
      if (!source.enabled) continue;
      try {
        await this.pollSource(source);
      } catch (err) {
        this.metrics.errors += 1;
        this.deps.metrics.errorsTotal.labels(source.provider, 'fetch').inc();
        this.recordError(err);
      }
    }
    this.metrics.lastPollAt = new Date().toISOString();
    this.deps.metrics.lastPollTimestamp.set(Date.now() / 1000);
    this.recordSuccess();
  }

  private async pollSource(source: JobBoardSource): Promise<void> {
    this.metrics.sourcesPolled += 1;
    this.deps.metrics.sourcesPolled.labels(source.provider).inc();

    const posts: JobBoardPost[] = await this.deps.client.fetchPosts(source);
    for (const post of posts) {
      const event = mapJobBoardPostToRawEvent(post);
      if (this.seenEventIds.has(event.sourceEventId)) {
        this.metrics.postsDuplicated += 1;
        this.deps.metrics.postsDuplicated.labels(source.provider).inc();
        continue;
      }

      try {
        await processOpportunity(event, this.deps.processDeps);
        this.markSeen(event.sourceEventId);
        this.metrics.postsProcessed += 1;
        this.deps.metrics.postsProcessed.labels(source.provider).inc();
      } catch (err) {
        this.metrics.errors += 1;
        this.deps.metrics.errorsTotal.labels(source.provider, 'process').inc();
        this.deps.logger.error(
          { err: err instanceof Error ? err.message : String(err), sourceEventId: event.sourceEventId },
          'jobboard post processing failed',
        );
      }
    }
  }

  /** Test hook: run a single poll cycle synchronously. */
  async pollOnce(): Promise<JobBoardsConnectorMetrics> {
    await this.pollAll();
    return this.getMetrics();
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
    if (this.state === 'DEGRADED' || this.state === 'STARTING') {
      this.setState('RUNNING');
    }
  }

  private recordError(err: unknown): void {
    this.lastErrorAt = new Date().toISOString();
    const message = err instanceof Error ? err.message : String(err);
    this.lastErrorCategory = message.includes('429') ? 'RATE_LIMITED' : 'UNKNOWN';
    if (this.state === 'RUNNING') {
      this.setState('DEGRADED');
    }
    this.deps.logger.warn({ err: message, state: this.state }, 'jobboards connector error');
  }
}
