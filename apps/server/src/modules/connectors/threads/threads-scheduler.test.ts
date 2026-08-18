import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ThreadsScheduler, type ThreadsRunner } from './threads-scheduler.js';
import type { ThreadsQuery } from './threads-query-set.js';
import type { QueryRunResult } from './threads-connector.js';

const QUERIES: ThreadsQuery[] = [
  { id: 'q-a', text: 'alpha', language: 'vi' },
  { id: 'q-b', text: 'beta', language: 'vi' },
  { id: 'q-c', text: 'gamma', language: 'en' },
  { id: 'q-d', text: 'delta', language: 'en' },
];

function fakeLogger(): unknown {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
}

function makeResult(queryId: string): QueryRunResult {
  return { queryId, fetched: 0, ingested: 0, results: [], highWaterUnixSeconds: 0 };
}

describe('ThreadsScheduler', () => {
  beforeEach(() => vi.useRealTimers());
  afterEach(() => vi.useRealTimers());

  it('executes all configured queries in a round', async () => {
    const executed: string[] = [];
    const runner: ThreadsRunner = {
      runQuery: vi.fn(async (q: ThreadsQuery) => {
        executed.push(q.id);
        return makeResult(q.id);
      }),
    };
    const scheduler = new ThreadsScheduler(
      { searchIntervalMs: 1000, maxConcurrentQueries: 2 },
      { connector: runner, queries: QUERIES, logger: fakeLogger() as never },
    );
    scheduler.start();
    // Wait long enough for one round to complete.
    await new Promise((r) => setTimeout(r, 150));
    await scheduler.stop('test');
    expect(executed.sort()).toEqual(['q-a', 'q-b', 'q-c', 'q-d']);
    expect(scheduler.health().roundsCompleted).toBeGreaterThanOrEqual(1);
  });

  it('respects the concurrency limit', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const runner: ThreadsRunner = {
      runQuery: vi.fn(async (q: ThreadsQuery) => {
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((r) => setTimeout(r, 20));
        inFlight--;
        return makeResult(q.id);
      }),
    };
    const scheduler = new ThreadsScheduler(
      { searchIntervalMs: 2000, maxConcurrentQueries: 2 },
      { connector: runner, queries: QUERIES, logger: fakeLogger() as never },
    );
    scheduler.start();
    await new Promise((r) => setTimeout(r, 120));
    await scheduler.stop('test');
    expect(maxInFlight).toBeLessThanOrEqual(2);
    expect(maxInFlight).toBeGreaterThanOrEqual(1);
  });

  it('prevents overlapping execution of the same query', async () => {
    // A slow query that takes longer than the interval would normally overlap,
    // but the per-query mutex must skip the second run.
    const starts: Record<string, number> = { 'q-slow': 0 };
    const releases: Array<() => void> = [];
    const runner: ThreadsRunner = {
      runQuery: vi.fn(async (q: ThreadsQuery) => {
        if (q.id === 'q-slow') {
          starts['q-slow']!++;
          await new Promise<void>((resolve) => {
            releases.push(resolve);
          });
          return makeResult(q.id);
        }
        return makeResult(q.id);
      }),
    };
    const slowQueries: ThreadsQuery[] = [{ id: 'q-slow', text: 'slow', language: 'vi' }];
    const scheduler = new ThreadsScheduler(
      { searchIntervalMs: 30, maxConcurrentQueries: 1 },
      { connector: runner, queries: slowQueries, logger: fakeLogger() as never },
    );
    scheduler.start();
    await new Promise((r) => setTimeout(r, 100));
    // Only one in-flight run should have started; subsequent rounds skipped it.
    expect(starts['q-slow']).toBe(1);
    expect(scheduler.health().inFlight).toBe(1);
    // Release the slow query and stop.
    for (const release of releases) release();
    await scheduler.stop('test');
  });

  it('survives an individual query failure and continues other queries', async () => {
    const executed: string[] = [];
    const runner: ThreadsRunner = {
      runQuery: vi.fn(async (q: ThreadsQuery) => {
        if (q.id === 'q-b') throw new Error('boom');
        executed.push(q.id);
        return makeResult(q.id);
      }),
    };
    const scheduler = new ThreadsScheduler(
      { searchIntervalMs: 1000, maxConcurrentQueries: 2 },
      { connector: runner, queries: QUERIES, logger: fakeLogger() as never },
    );
    scheduler.start();
    await new Promise((r) => setTimeout(r, 150));
    await scheduler.stop('test');
    expect(executed).toContain('q-a');
    expect(executed).toContain('q-c');
    expect(executed).toContain('q-d');
    // Scheduler must still be healthy (running false after stop, but no crash).
    expect(scheduler.health().lastError).toBeNull();
  });

  it('stops cleanly on shutdown and resolves in-flight queries', async () => {
    const runner: ThreadsRunner = {
      runQuery: vi.fn(async (q: ThreadsQuery) => {
        await new Promise((r) => setTimeout(r, 30));
        return makeResult(q.id);
      }),
    };
    const scheduler = new ThreadsScheduler(
      { searchIntervalMs: 1000, maxConcurrentQueries: 2 },
      { connector: runner, queries: QUERIES, logger: fakeLogger() as never },
    );
    scheduler.start();
    await new Promise((r) => setTimeout(r, 20));
    await scheduler.stop('graceful');
    expect(scheduler.health().running).toBe(false);
    expect(scheduler.health().inFlight).toBe(0);
  });
});
