import type { Logger } from '@job-radar/observability';
import type { ConnectorHealth, ConnectorState, ProcessResult } from '@job-radar/contracts';
import { processOpportunity, type ProcessDeps } from '@job-radar/core';
import type { ThreadsMetrics } from './threads-metrics.js';
import { setConnectorStateGauge } from './threads-metrics.js';
import { ThreadsClient, type KeywordSearchParams } from './threads-client.js';
import { mapThreadsPost, parseThreadsTimestamp } from './threads-mapper.js';
import type { ThreadsQuery } from './threads-query-set.js';
import { THREADS_SINCE_FLOOR_SECONDS } from './threads-query-set.js';
import {
  ThreadsApiError,
  type ThreadsErrorCategory,
} from './threads-errors.js';
import type { CheckpointStore, QueryWatermark } from './threads-checkpoint.js';

export interface ThreadsConnectorConfig {
  sourceId: string;
  searchLimit: number;
  queryLookbackSeconds: number;
  /** Optional override for the received timestamp (tests). */
  nowProvider?: () => Date;
}

export interface ThreadsConnectorDeps {
  client: ThreadsClient;
  metrics: ThreadsMetrics;
  checkpoint: CheckpointStore;
  process: ProcessDeps;
  logger: Logger;
}

export interface QueryRunResult {
  queryId: string;
  fetched: number;
  ingested: number;
  results: ProcessResult[];
  highWaterUnixSeconds: number;
}

const AUTH_CATEGORIES: ReadonlySet<ThreadsErrorCategory> = new Set(['AUTH_INVALID', 'PERMISSION_DENIED']);

export class ThreadsConnector {
  private readonly cfg: ThreadsConnectorConfig;
  private readonly deps: ThreadsConnectorDeps;
  private state: ConnectorState = 'STARTING';
  private lastSuccessIso: string | null = null;
  private lastErrorIso: string | null = null;
  private lastErrorCategory: ThreadsErrorCategory | null = null;
  private retryAtIso: string | null = null;

  constructor(cfg: ThreadsConnectorConfig, deps: ThreadsConnectorDeps) {
    this.cfg = cfg;
    this.deps = deps;
  }

  getState(): ConnectorState {
    return this.state;
  }

  setState(state: ConnectorState): void {
    this.state = state;
    setConnectorStateGauge(this.deps.metrics, state);
  }

  health(): ConnectorHealth {
    const base: ConnectorHealth = {
      state: this.state,
      sourceId: this.cfg.sourceId,
      ...(this.lastSuccessIso !== null ? { lastSuccessAt: this.lastSuccessIso } : {}),
      ...(this.lastErrorIso !== null ? { lastErrorAt: this.lastErrorIso } : {}),
      ...(this.retryAtIso !== null ? { retryAt: this.retryAtIso } : {}),
      ...(this.lastErrorCategory !== null ? { reasonCode: this.lastErrorCategory } : {}),
    };
    return base;
  }

  /**
   * Run a single query against the Threads API and ingest every returned post
   * through the existing Phase 0 pipeline. Cross-query and restart duplicates
   * are absorbed by the (source_id, source_event_id) DB idempotency.
   */
  async runQuery(query: ThreadsQuery, signal: AbortSignal): Promise<QueryRunResult> {
    const { client, metrics, checkpoint, process: processDeps, logger } = this.deps;
    const now = this.cfg.nowProvider ? this.cfg.nowProvider() : new Date();

    const prior = checkpoint.getQuery(query.id);
    const baseHighWater = prior?.highWaterUnixSeconds ?? 0;
    const since = Math.max(
      THREADS_SINCE_FLOOR_SECONDS,
      baseHighWater - this.cfg.queryLookbackSeconds,
    );

    const params: KeywordSearchParams = {
      q: query.text,
      searchType: 'RECENT',
      searchMode: 'KEYWORD',
      since,
      limit: this.cfg.searchLimit,
    };

    metrics.requestsTotal.labels(query.id).inc();
    const startMs = performance.now();

    let page;
    try {
      page = await client.keywordSearch(params, signal);
    } catch (err) {
      const duration = (performance.now() - startMs) / 1000;
      metrics.queryDuration.labels(query.id).observe(duration);
      this.recordError(err, now);
      if (err instanceof ThreadsApiError) {
        if (err.category === 'RATE_LIMITED') metrics.rateLimitsTotal.inc();
        metrics.requestErrorsTotal.labels(err.category).inc();
      } else {
        metrics.requestErrorsTotal.labels('UNKNOWN').inc();
      }
      logger.warn(
        { queryId: query.id, durationMs: Math.round(duration * 1000), safeUrl: client.safeRequestUrl(params) },
        'threads query failed',
      );
      throw err;
    }

    const duration = (performance.now() - startMs) / 1000;
    metrics.queryDuration.labels(query.id).observe(duration);
    metrics.resultsTotal.labels(query.id).inc(page.posts.length);
    this.recordSuccess(now);

    // Ingest each post through the real Phase 0 pipeline.
    const results: ProcessResult[] = [];
    let maxPublishedUnix = baseHighWater;
    for (const post of page.posts) {
      const event = mapThreadsPost(post, {
        sourceId: this.cfg.sourceId,
        queryId: query.id,
        receivedAt: now,
      });
      const publishedDate = parseThreadsTimestamp(post.timestamp);
      if (publishedDate) {
        const pubUnix = Math.floor(publishedDate.getTime() / 1000);
        if (pubUnix > maxPublishedUnix) maxPublishedUnix = pubUnix;
        const delay = Math.max(0, (now.getTime() - publishedDate.getTime()) / 1000);
        metrics.detectionDelaySeconds.observe(delay);
      }
      const result = await processOpportunity(event, processDeps);
      results.push(result);
      metrics.resultsIngestedTotal.labels(query.id).inc();
    }

    // Advance the per-query watermark. Even queries with no results advance
    // last-request/last-success so restarts know where we left off.
    const nextWatermark: QueryWatermark = {
      queryId: query.id,
      highWaterUnixSeconds: maxPublishedUnix,
      lastRequestIso: now.toISOString(),
      lastSuccessIso: now.toISOString(),
    };
    await checkpoint.saveQuery(nextWatermark);

    logger.info(
      { queryId: query.id, fetched: page.posts.length, ingested: results.length, durationMs: Math.round(duration * 1000) },
      'threads query completed',
    );

    return {
      queryId: query.id,
      fetched: page.posts.length,
      ingested: results.length,
      results,
      highWaterUnixSeconds: maxPublishedUnix,
    };
  }

  private recordSuccess(now: Date): void {
    this.lastSuccessIso = now.toISOString();
    this.lastErrorIso = null;
    this.lastErrorCategory = null;
    this.retryAtIso = null;
    this.deps.metrics.lastSuccessTimestamp.set(Math.floor(now.getTime() / 1000));
    if (this.state === 'STARTING' || this.state === 'DEGRADED' || this.state === 'RATE_LIMITED') {
      this.setState('RUNNING');
    }
  }

  private recordError(err: unknown, now: Date): void {
    this.lastErrorIso = now.toISOString();
    if (err instanceof ThreadsApiError) {
      this.lastErrorCategory = err.category;
      if (AUTH_CATEGORIES.has(err.category)) {
        this.setState('AUTH_REQUIRED');
      } else if (err.category === 'RATE_LIMITED') {
        this.setState('RATE_LIMITED');
        if (err.retryAfterSeconds !== null) {
          this.retryAtIso = new Date(now.getTime() + err.retryAfterSeconds * 1000).toISOString();
        }
      } else if (err.category === 'PARSER_SCHEMA' || err.category === 'CONFIG_INVALID') {
        this.setState('DEGRADED');
      } else {
        this.setState('DEGRADED');
      }
    } else {
      this.lastErrorCategory = 'UNKNOWN';
      this.setState('DEGRADED');
    }
  }
}
