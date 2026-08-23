import type { Logger } from '@job-radar/observability';
import type { ConnectorHealth, ConnectorState } from '@job-radar/contracts';
import { processOpportunity, type ProcessDeps } from '@job-radar/core';
import type { AtsCompany } from './ats-types.js';
import type { AtsApiClient } from './ats-types.js';
import { mapAtsJobToRawEvent } from './ats-mapper.js';
import type { AtsMetrics } from './ats-metrics.js';
import { setAtsStateGauge } from './ats-metrics.js';

/**
 * ATS connector orchestrator.
 *
 * Polls configured ATS companies at a configurable interval, normalizes the
 * responses, deduplicates by sourceEventId, and routes each job through
 * processOpportunity. Does NOT do independent scoring, persistence, or
 * notification — that happens in the core pipeline.
 */

export interface AtsConnectorDeps {
  logger: Logger;
  processDeps: ProcessDeps;
  client: AtsApiClient;
  metrics: AtsMetrics;
  companies: AtsCompany[];
  pollIntervalMs: number;
}

export interface AtsConnectorMetrics {
  companiesPolled: number;
  jobsProcessed: number;
  jobsDuplicated: number;
  errors: number;
  lastPollAt: string | null;
}

export class AtsConnector {
  private readonly deps: AtsConnectorDeps;
  private readonly seenEventIds = new Set<string>();
  private readonly seenOrder: string[] = [];
  private readonly maxSeen = 50000;

  private state: ConnectorState = 'STARTING';
  private lastSuccessAt: string | null = null;
  private lastErrorAt: string | null = null;
  private lastErrorCategory: string | null = null;
  private metrics: AtsConnectorMetrics = {
    companiesPolled: 0,
    jobsProcessed: 0,
    jobsDuplicated: 0,
    errors: 0,
    lastPollAt: null,
  };
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(deps: AtsConnectorDeps) {
    this.deps = deps;
  }

  getState(): ConnectorState {
    return this.state;
  }

  private setState(state: ConnectorState): void {
    this.state = state;
    setAtsStateGauge(this.deps.metrics, state);
  }

  health(): ConnectorHealth {
    return {
      state: this.state,
      sourceId: 'ats',
      ...(this.lastSuccessAt !== null ? { lastSuccessAt: this.lastSuccessAt } : {}),
      ...(this.lastErrorAt !== null ? { lastErrorAt: this.lastErrorAt } : {}),
      ...(this.lastErrorCategory !== null ? { reasonCode: this.lastErrorCategory } : {}),
    };
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.setState('RUNNING');
    this.deps.logger.info({ companyCount: this.deps.companies.length }, 'ats connector: starting');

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
    this.deps.logger.info('ats connector: stopped');
  }

  isRunning(): boolean {
    return this.running;
  }

  getMetrics(): AtsConnectorMetrics {
    return { ...this.metrics };
  }

  async pollAll(): Promise<void> {
    for (const company of this.deps.companies) {
      try {
        await this.pollCompany(company);
      } catch (err) {
        this.metrics.errors += 1;
        this.deps.metrics.errorsTotal.labels(company.ats, 'fetch').inc();
        this.recordError(err);
      }
    }
    this.metrics.lastPollAt = new Date().toISOString();
    this.deps.metrics.lastPollTimestamp.set(Date.now() / 1000);
    this.recordSuccess();
  }

  private async pollCompany(company: AtsCompany): Promise<void> {
    this.metrics.companiesPolled += 1;
    this.deps.metrics.companiesPolled.labels(company.ats).inc();

    const jobs = await this.deps.client.fetchJobs(company);
    for (const job of jobs) {
      const event = mapAtsJobToRawEvent(job, company);
      if (this.seenEventIds.has(event.sourceEventId)) {
        this.metrics.jobsDuplicated += 1;
        this.deps.metrics.jobsDuplicated.labels(company.ats).inc();
        continue;
      }

      try {
        await processOpportunity(event, this.deps.processDeps);
        this.markSeen(event.sourceEventId);
        this.metrics.jobsProcessed += 1;
        this.deps.metrics.jobsProcessed.labels(company.ats).inc();
      } catch (err) {
        this.metrics.errors += 1;
        this.deps.metrics.errorsTotal.labels(company.ats, 'process').inc();
        this.deps.logger.error(
          { err: err instanceof Error ? err.message : String(err), sourceEventId: event.sourceEventId },
          'ats job processing failed',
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
    if (this.state === 'DEGRADED' || this.state === 'STARTING') {
      this.setState('RUNNING');
    }
  }

  private recordError(err: unknown): void {
    this.lastErrorAt = new Date().toISOString();
    const message = err instanceof Error ? err.message : String(err);
    this.lastErrorCategory = 'UNKNOWN';
    this.deps.logger.warn({ err: message, state: this.state }, 'ats connector error');
  }
}
