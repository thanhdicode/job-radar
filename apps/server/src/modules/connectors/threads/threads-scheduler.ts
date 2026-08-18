import type { Logger } from '@job-radar/observability';
import type { QueryRunResult } from './threads-connector.js';
import type { ThreadsQuery } from './threads-query-set.js';

export interface ThreadsSchedulerConfig {
  searchIntervalMs: number;
  maxConcurrentQueries: number;
}

/** Minimal runner surface the scheduler requires. */
export interface ThreadsRunner {
  runQuery(query: ThreadsQuery, signal: AbortSignal): Promise<QueryRunResult>;
}

export interface ThreadsSchedulerDeps {
  connector: ThreadsRunner;
  queries: readonly ThreadsQuery[];
  logger: Logger;
}

export interface SchedulerHealth {
  running: boolean;
  roundsCompleted: number;
  lastRoundStartedAt: string | null;
  lastRoundEndedAt: string | null;
  inFlight: number;
  lastError: string | null;
}

/**
 * Continuous query scheduler for the Threads connector.
 *
 * - Bounded concurrency (semaphore) limits simultaneous in-flight queries.
 * - Per-query mutex prevents overlapping runs of the same query.
 * - Queries are staggered across the interval to avoid bursts.
 * - Individual query failures never stop the scheduler or other queries.
 * - Clean shutdown via AbortSignal; no unbounded timers/promises.
 */
export class ThreadsScheduler {
  private readonly cfg: ThreadsSchedulerConfig;
  private readonly deps: ThreadsSchedulerDeps;
  private readonly abortController = new AbortController();
  private readonly inFlightQueries = new Map<string, Promise<void>>();
  private loopPromise: Promise<void> | null = null;
  private roundsCompleted = 0;
  private lastRoundStartedAt: string | null = null;
  private lastRoundEndedAt: string | null = null;
  private lastError: string | null = null;
  private running = false;

  constructor(cfg: ThreadsSchedulerConfig, deps: ThreadsSchedulerDeps) {
    this.cfg = cfg;
    this.deps = deps;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.loopPromise = this.loop().catch((err) => {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.deps.logger.error({ err: this.lastError }, 'threads scheduler loop crashed');
    });
  }

  async stop(reason: string): Promise<void> {
    if (!this.running) return;
    this.running = false;
    this.abortController.abort();
    // Wait for the loop to finish and in-flight queries to settle.
    if (this.loopPromise) {
      await this.loopPromise.catch(() => {});
    }
    await Promise.allSettled([...this.inFlightQueries.values()]);
    this.inFlightQueries.clear();
    this.deps.logger.info({ reason }, 'threads scheduler stopped');
  }

  health(): SchedulerHealth {
    return {
      running: this.running,
      roundsCompleted: this.roundsCompleted,
      lastRoundStartedAt: this.lastRoundStartedAt,
      lastRoundEndedAt: this.lastRoundEndedAt,
      inFlight: this.inFlightQueries.size,
      lastError: this.lastError,
    };
  }

  get signal(): AbortSignal {
    return this.abortController.signal;
  }

  private async loop(): Promise<void> {
    const { queries, logger } = this.deps;
    const signal = this.abortController.signal;
    logger.info(
      { queryCount: queries.length, intervalMs: this.cfg.searchIntervalMs, maxConcurrent: this.cfg.maxConcurrentQueries },
      'threads scheduler started',
    );
    while (this.running && !signal.aborted) {
      this.lastRoundStartedAt = new Date().toISOString();
      const tickStart = performance.now();
      await this.runRound();
      this.roundsCompleted++;
      this.lastRoundEndedAt = new Date().toISOString();
      const elapsedMs = performance.now() - tickStart;
      const sleepMs = Math.max(0, this.cfg.searchIntervalMs - elapsedMs);
      if (this.running && !signal.aborted && sleepMs > 0) {
        await sleepMs2(sleepMs, signal);
      }
    }
  }

  /** Run one round of all queries with bounded concurrency + per-query mutex. */
  private async runRound(): Promise<void> {
    const { queries, logger } = this.deps;
    const signal = this.abortController.signal;
    const concurrency = Math.max(1, this.cfg.maxConcurrentQueries);
    const staggerMs = queries.length > 0 ? Math.max(1, Math.floor(this.cfg.searchIntervalMs / queries.length / 2)) : 0;

    const queue = [...queries];
    const workers: Promise<void>[] = [];
    for (let w = 0; w < concurrency; w++) {
      workers.push(this.worker(queue, signal, staggerMs));
    }
    await Promise.allSettled(workers);
    void logger;
  }

  private async worker(
    queue: ThreadsQuery[],
    signal: AbortSignal,
    staggerMs: number,
  ): Promise<void> {
    while (queue.length > 0 && !signal.aborted) {
      const query = queue.shift();
      if (!query) break;
      await this.runOneQuery(query, signal);
      if (queue.length > 0 && staggerMs > 0 && !signal.aborted) {
        await sleepMs2(staggerMs, signal);
      }
    }
  }

  private async runOneQuery(query: ThreadsQuery, signal: AbortSignal): Promise<void> {
    const { connector, logger } = this.deps;
    // Per-query mutex: skip if a previous run of this query is still in flight.
    const existing = this.inFlightQueries.get(query.id);
    if (existing) {
      logger.debug({ queryId: query.id }, 'threads query already in flight; skipping');
      return;
    }
    const run = (async () => {
      try {
        await connector.runQuery(query, signal);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        logger.warn({ queryId: query.id, err: msg }, 'threads query failed in scheduler');
        // Swallowed at scheduler level: one broken query must not stop monitoring.
      } finally {
        this.inFlightQueries.delete(query.id);
      }
    })();
    this.inFlightQueries.set(query.id, run);
    await run;
  }
}

function sleepMs2(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}
