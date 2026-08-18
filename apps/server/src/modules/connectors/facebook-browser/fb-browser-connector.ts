import type { ConnectorHealth, ConnectorState } from '@job-radar/contracts';
import { processOpportunity, type ProcessDeps } from '@job-radar/core';
import type { Logger } from '@job-radar/observability';
import type { FbBrowserMetrics } from './fb-browser-metrics.js';
import { setFbBrowserStateGauge } from './fb-browser-metrics.js';
import { mapFbPost } from './fb-browser-mapper.js';
import type { WebhookPayload } from './fb-browser-schemas.js';

export interface FbBrowserConnectorConfig {
  sourceId: string;
  crawlerBaseUrl: string;
  crawlIntervalMs: number;
  enabled: boolean;
}

export interface FbBrowserConnectorDeps {
  metrics: FbBrowserMetrics;
  process: ProcessDeps;
  logger: Logger;
}

export interface IngestResult {
  received: number;
  ingested: number;
  duplicates: number;
  suppressed: number;
  errors: number;
}

/**
 * Facebook Browser connector — receives matched posts from the Python crawler
 * via HTTP webhook and processes them through the standard pipeline.
 *
 * The Python crawler handles:
 * - Browser automation (Playwright + anti-detection)
 * - Group scraping (30-40 groups)
 * - Keyword pre-filtering (VN + EN)
 *
 * This connector handles:
 * - Webhook payload validation (Zod)
 * - Mapping to RawOpportunityEvent
 * - processOpportunity pipeline (FastScore → dedup → Telegram notify)
 * - Health reporting
 */
export class FbBrowserConnector {
  private state: ConnectorState = 'STARTING';
  private lastSuccessIso: string | null = null;
  private lastErrorIso: string | null = null;
  private lastErrorCategory: string | null = null;
  private readonly seenEventIds = new Set<string>();
  private readonly maxSeenCache = 10000;

  constructor(
    private readonly cfg: FbBrowserConnectorConfig,
    private readonly deps: FbBrowserConnectorDeps,
  ) {}

  getState(): ConnectorState {
    return this.state;
  }

  health(): ConnectorHealth {
    const base: ConnectorHealth = {
      state: this.state,
      sourceId: this.cfg.sourceId,
    };
    if (this.lastSuccessIso) base.lastSuccessAt = this.lastSuccessIso;
    if (this.lastErrorIso) base.lastErrorAt = this.lastErrorIso;
    if (this.lastErrorCategory) base.reasonCode = this.lastErrorCategory;
    return base;
  }

  /**
   * Process a webhook payload from the Python crawler.
   * Each post in the payload is mapped to a RawOpportunityEvent and
   * processed through the pipeline.
   */
  async ingestWebhookPayload(payload: WebhookPayload): Promise<IngestResult> {
    const { metrics, process: processDeps, logger } = this.deps;
    const now = new Date();

    metrics.webhookRequestsTotal.labels(payload.source_id).inc();
    metrics.postsReceivedTotal.labels(payload.source_id).inc(payload.posts.length);

    let ingested = 0;
    let duplicates = 0;
    let suppressed = 0;
    let errors = 0;

    for (const job of payload.posts) {
      const sourceEventId = `${job.post.group_id}:${job.post.post_id}`;

      // Idempotency check — in-memory dedup for webhook retries
      if (this.seenEventIds.has(sourceEventId)) {
        duplicates++;
        metrics.postsDuplicateTotal.labels(payload.source_id).inc();
        continue;
      }

      // Track seen IDs (bounded cache)
      this.seenEventIds.add(sourceEventId);
      if (this.seenEventIds.size > this.maxSeenCache) {
        // Evict oldest entries (first ~1000)
        const iter = this.seenEventIds.values();
        for (let i = 0; i < 1000; i++) {
          const val = iter.next();
          if (val.done) break;
          this.seenEventIds.delete(val.value);
        }
      }

      try {
        const rawEvent = mapFbPost(job, {
          sourceId: this.cfg.sourceId,
          receivedAt: now,
        });

        const result = await processOpportunity(rawEvent, processDeps);

        if (result.outcome === 'CREATED_AND_ALERTED' || result.outcome === 'CREATED_NO_ALERT') {
          ingested++;
          metrics.postsIngestedTotal.labels(payload.source_id).inc();
        } else if (result.outcome === 'DUPLICATE_OBSERVATION') {
          duplicates++;
          metrics.postsDuplicateTotal.labels(payload.source_id).inc();
        } else {
          suppressed++;
          metrics.postsSuppressedTotal.labels(payload.source_id).inc();
        }

        logger.debug(
          {
            sourceEventId,
            outcome: result.outcome,
            opportunityId: result.opportunityId,
            score: result.score.band,
          },
          'fb browser post processed',
        );
      } catch (err) {
        errors++;
        const msg = err instanceof Error ? err.message : String(err);
        logger.error({ err: msg, sourceEventId }, 'fb browser post processing failed');
      }
    }

    this.recordSuccess(now);

    logger.info(
      {
        sourceId: payload.source_id,
        received: payload.posts.length,
        ingested,
        duplicates,
        suppressed,
        errors,
      },
      'fb browser webhook processed',
    );

    return { received: payload.posts.length, ingested, duplicates, suppressed, errors };
  }

  private recordSuccess(now: Date): void {
    this.lastSuccessIso = now.toISOString();
    this.lastErrorIso = null;
    this.lastErrorCategory = null;
    this.deps.metrics.lastSuccessTimestamp.set(Math.floor(now.getTime() / 1000));
    if (this.state === 'STARTING' || this.state === 'DEGRADED') {
      this.setState('RUNNING');
    }
  }

  private recordError(category: string, now: Date): void {
    this.lastErrorIso = now.toISOString();
    this.lastErrorCategory = category;
    this.deps.metrics.lastErrorTimestamp.set(Math.floor(now.getTime() / 1000));
    this.deps.metrics.webhookErrorsTotal.labels(category).inc();
    if (category === 'AUTH_REQUIRED') {
      this.setState('AUTH_REQUIRED');
    } else {
      this.setState('DEGRADED');
    }
  }

  private setState(state: ConnectorState): void {
    this.state = state;
    setFbBrowserStateGauge(this.deps.metrics, state, this.cfg.sourceId);
  }
}
