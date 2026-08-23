import type { Logger } from '@job-radar/observability';
import type { ConnectorHealth, ConnectorState } from '@job-radar/contracts';
import { processOpportunity, type ProcessDeps } from '@job-radar/core';
import type { JobSpyClient, JobSpySearchSpec } from './jobspy-client.js';
import type { JobSpyMetrics } from './jobspy-metrics.js';
import { setJobSpyStateGauge } from './jobspy-metrics.js';
import { mapJobSpyJobToRawEvent } from './jobspy-mapper.js';

/**
 * JobSpy connector orchestrator — pulls aggregated listings from the Python
 * sidecar service on a controlled schedule and routes them through
 * processOpportunity. OFF by default (JOBSPY_ENABLED=false) — the operator
 * explicitly accepts platform ToS risk before enabling.
 */

export interface JobSpyConnectorDeps {
  logger: Logger;
  processDeps: ProcessDeps;
  client: JobSpyClient;
  metrics: JobSpyMetrics;
  searches: JobSpySearchSpec[];
  pollIntervalMs: number;
}

export interface JobSpyConnectorMetrics {
  polls: number;
  jobsProcessed: number;
  jobsDuplicated: number;
  errors: number;
  lastPollAt: string | null;
}

export class JobSpyConnector {
  private readonly deps: JobSpyConnectorDeps;
  private readonly seenEventIds = new Set<string>();
  private readonly seenOrder: string[] = [];
  private readonly maxSeen = 50000;

  private state: ConnectorState = 'STARTING';
  private lastSuccessAt: string | null = null;
  private lastErrorAt: string | null = null;
  private lastErrorCategory: string | null = null;
  private metrics: JobSpyConnectorMetrics = {
    polls: 0,
    jobsProcessed: 0,
    jobsDuplicated: 0,
    errors: 0,
    lastPollAt: null,
  };
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private polling = false;

  constructor(deps: JobSpyConnectorDeps) {
    this.deps = deps;
  }

  getState(): ConnectorState {
    return this.state;
  }

  private setState(state: ConnectorState): void {
    this.state = state;
    setJobSpyStateGauge(this.deps.metrics, state);
  }

  health(): ConnectorHealth {
    return {
      state: this.state,
      sourceId: 'jobspy',
      ...(this.lastSuccessAt !== null ? { lastSuccessAt: this.lastSuccessAt } : {}),
      ...(this.lastErrorAt !== null ? { lastErrorAt: this.lastErrorAt } : {}),
      ...(this.lastErrorCategory !== null ? { reasonCode: this.lastErrorCategory } : {}),
    };
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.setState('RUNNING');
    this.deps.logger.info(
      { searchCount: this.deps.searches.length },
      'jobspy connector: starting',
    );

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
    this.deps.logger.info('jobspy connector: stopped');
  }

  isRunning(): boolean {
    return this.running;
  }

  getMetrics(): JobSpyConnectorMetrics {
    return { ...this.metrics };
  }

  async pollAll(): Promise<void> {
    // Never overlap polls — a scrape can take up to the client timeout.
    if (this.polling) {
      this.deps.logger.debug('jobspy poll skipped: previous cycle still running');
      return;
    }
    this.polling = true;
    try {
      const jobs = await this.deps.client.search(this.deps.searches);
      this.deps.metrics.searchesTotal.labels('cycle').inc();

      for (const job of jobs) {
        const event = mapJobSpyJobToRawEvent(job);
        if (this.seenEventIds.has(event.sourceEventId)) {
          this.metrics.jobsDuplicated += 1;
          this.deps.metrics.jobsDuplicated.labels(job.site).inc();
          continue;
        }

        try {
          await processOpportunity(event, this.deps.processDeps);
          this.markSeen(event.sourceEventId);
          this.metrics.jobsProcessed += 1;
          this.deps.metrics.jobsProcessed.labels(job.site).inc();
        } catch (err) {
          this.metrics.errors += 1;
          this.deps.metrics.errorsTotal.labels('process').inc();
          this.deps.logger.error(
            { err: err instanceof Error ? err.message : String(err), sourceEventId: event.sourceEventId },
            'jobspy job processing failed',
          );
        }
      }

      this.metrics.polls += 1;
      this.metrics.lastPollAt = new Date().toISOString();
      this.deps.metrics.lastPollTimestamp.set(Date.now() / 1000);
      this.recordSuccess();
    } finally {
      this.polling = false;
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
    if (this.state !== 'RUNNING') {
      this.setState('RUNNING');
    }
  }

  private recordError(err: unknown): void {
    this.lastErrorAt = new Date().toISOString();
    const message = err instanceof Error ? err.message : String(err);
    this.lastErrorCategory = message.includes('timed out') ? 'TIMEOUT' : 'UNKNOWN';
    this.metrics.errors += 1;
    this.deps.metrics.errorsTotal.labels('fetch').inc();
    if (this.state === 'RUNNING') {
      this.setState('DEGRADED');
    }
    this.deps.logger.warn({ err: message, state: this.state }, 'jobspy connector error');
  }
}
