import { beforeEach, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { createMetricsRegistry } from '@job-radar/observability';
import { createXMetrics } from './x-metrics.js';
import { XUsageGuard } from './x-usage-guard.js';

const SOURCE_ID = '00000000-0000-0000-0000-000000000033';

class MemoryPool {
  state: unknown = null;
  async query(sql: string, params: unknown[]): Promise<{ rows: Array<{ state_json: unknown }> }> {
    if (sql.startsWith('SELECT')) {
      return this.state ? { rows: [{ state_json: this.state }] } : { rows: [] };
    }
    this.state = JSON.parse(String(params[1]));
    return { rows: [] };
  }
}

describe('X usage guard', () => {
  let now = new Date('2026-08-12T12:00:00Z');
  let pool: MemoryPool;

  beforeEach(() => {
    now = new Date('2026-08-12T12:00:00Z');
    pool = new MemoryPool();
  });

  function makeGuard(dailySoft = 2, dailyHard = 3, monthlySoft = 4, monthlyHard = 5): XUsageGuard {
    return new XUsageGuard(
      {
        enabled: true,
        sourceId: SOURCE_ID,
        dailySoftLimit: dailySoft,
        dailyHardLimit: dailyHard,
        monthlySoftLimit: monthlySoft,
        monthlyHardLimit: monthlyHard,
      },
      pool as unknown as pg.Pool,
      createXMetrics(createMetricsRegistry()),
      () => now,
    );
  }

  it('tracks zero, soft, hard, and above hard usage', async () => {
    const guard = makeGuard();
    await guard.load();
    expect(guard.snapshot().dailyPosts).toBe(0);

    expect((await guard.recordDeliveredPost('1')).dailySoftReached).toBe(false);
    expect((await guard.recordDeliveredPost('2')).dailySoftReached).toBe(true);
    expect((await guard.recordDeliveredPost('3')).dailyHardReached).toBe(true);
    expect(await guard.hardLimitReached()).toBe(true);
    expect((await guard.recordDeliveredPost('3')).dailyUniquePostIds).toBe(3);
  });

  it('rolls over UTC day and month deterministically', async () => {
    const guard = makeGuard(10, 20, 10, 20);
    await guard.load();
    await guard.recordDeliveredPost('1');
    now = new Date('2026-08-13T00:00:00Z');
    await guard.recordDeliveredPost('2');
    expect(guard.snapshot().dailyWindow).toBe('2026-08-13');
    expect(guard.snapshot().dailyPosts).toBe(1);
    expect(guard.snapshot().monthlyPosts).toBe(2);

    now = new Date('2026-09-01T00:00:00Z');
    await guard.recordDeliveredPost('3');
    expect(guard.snapshot().monthlyWindow).toBe('2026-09');
    expect(guard.snapshot().monthlyPosts).toBe(1);
  });

  it('reloads persisted state across restart', async () => {
    const guard1 = makeGuard();
    await guard1.load();
    await guard1.recordDeliveredPost('1');

    const guard2 = makeGuard();
    await guard2.load();
    expect(guard2.snapshot().dailyPosts).toBe(1);
    expect(guard2.snapshot().monthlyPosts).toBe(1);
  });

  it('disabled guard does not trip hard limit', async () => {
    const metrics = createXMetrics(createMetricsRegistry());
    const guard = new XUsageGuard(
      {
        enabled: false,
        sourceId: SOURCE_ID,
        dailySoftLimit: 0,
        dailyHardLimit: 0,
        monthlySoftLimit: 0,
        monthlyHardLimit: 0,
      },
      pool as unknown as pg.Pool,
      metrics,
      () => now,
    );
    await guard.load();
    await guard.recordDeliveredPost('1');
    expect(await guard.hardLimitReached()).toBe(false);
  });

  it('does not spam transition metrics for the same soft window', async () => {
    const registry = createMetricsRegistry();
    const metrics = createXMetrics(registry);
    const guard = new XUsageGuard(
      {
        enabled: true,
        sourceId: SOURCE_ID,
        dailySoftLimit: 1,
        dailyHardLimit: 10,
        monthlySoftLimit: 10,
        monthlyHardLimit: 20,
      },
      pool as unknown as pg.Pool,
      metrics,
      () => now,
    );
    await guard.load();
    await guard.recordDeliveredPost('1');
    await guard.recordDeliveredPost('2');
    const output = await registry.metrics();
    expect(output).toContain('jobradar_x_cost_guard_soft_limit_total{window="daily"} 1');
  });
});
