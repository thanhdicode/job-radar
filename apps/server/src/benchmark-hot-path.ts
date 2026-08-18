import { randomUUID } from 'node:crypto';
import { parseConfig } from '@job-radar/config';
import { createLogger, createMetricsRegistry, createHotPathMetrics } from '@job-radar/observability';
import { createPool, OpportunityRepository, runMigrations } from '@job-radar/database';
import {
  ExactDedupEngine,
  SystemClock,
  normalizeEvent,
  processOpportunity,
  scoreObservation,
} from '@job-radar/core';
import { createSyntheticEvent } from './modules/connectors/synthetic.js';
import { FakeNotifier } from './modules/telegram/fake-notifier.js';

const DEFAULT_WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx]!;
}

function summarize(values: number[]): { p50: number; p95: number; p99: number } {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
  };
}

function printSummary(label: string, values: number[]): void {
  const summary = summarize(values);
  console.log(
    `${label}: p50=${summary.p50.toFixed(3)}ms p95=${summary.p95.toFixed(3)}ms p99=${summary.p99.toFixed(3)}ms`,
  );
}

async function main(): Promise<void> {
  const config = parseConfig(process.env);
  const logger = createLogger({ level: 'warn' });

  logger.info('running migrations...');
  await runMigrations(config.env.DATABASE_URL);

  const pool = createPool({
    connectionString: config.env.DATABASE_URL,
    min: 2,
    max: 20,
  });
  const repo = new OpportunityRepository(pool);
  const dedup = new ExactDedupEngine();
  const clock = new SystemClock();
  const registry = createMetricsRegistry();
  const metrics = createHotPathMetrics(registry);
  const notifier = new FakeNotifier();
  const benchmarkRunId = randomUUID().slice(0, 8);

  const count = Number.parseInt(process.env['BENCH_COUNT'] ?? '200', 10);
  const latencies: number[] = [];
  const texts = [
    'Cần người làm landing page bán mỹ phẩm, budget 5tr, cần trong tuần, ib mình.',
    'Looking for a freelancer to build a small admin dashboard this week. DM me with a quote.',
    'Ai nhận fix lỗi Shopify không? Cần gấp, budget 3tr.',
    'Cần dev React làm tool automation, thanh toán đầy đủ, liên hệ Zalo.',
    'Need someone to build a Telegram bot for customer support. Paid. DM me.',
  ];

  // Warmup
  for (let i = 0; i < 10; i++) {
    const event = createSyntheticEvent({
      sourceEventId: `warmup-${benchmarkRunId}-${i}`,
      text: `${texts[i % texts.length]!} benchmark-warmup-${benchmarkRunId}-${i}`,
    });
    await processOpportunity(event, {
      repo, dedup, notifier, clock, metrics, workspaceId: DEFAULT_WORKSPACE_ID,
    });
  }
  notifier.reset();

  // Benchmark
  for (let i = 0; i < count; i++) {
    const event = createSyntheticEvent({
      sourceEventId: `bench-${benchmarkRunId}-${i}`,
      text: `${texts[i % texts.length]!} benchmark-${benchmarkRunId}-${i}`,
    });
    const start = process.hrtime.bigint();
    await processOpportunity(event, {
      repo, dedup, notifier, clock, metrics, workspaceId: DEFAULT_WORKSPACE_ID,
    });
    const end = process.hrtime.bigint();
    latencies.push(Number(end - start) / 1e6);
  }

  const summary = summarize(latencies);
  const avg = latencies.reduce((s, v) => s + v, 0) / latencies.length;
  const throughput = count / (latencies.reduce((s, v) => s + v, 0) / 1000);

  console.log('--- Hot-path benchmark ---');
  console.log(`events: ${count}`);
  console.log(`alerts sent (fake): ${notifier.callCount}`);
  console.log(
    `core synchronous path (DB + fake notifier): avg=${avg.toFixed(2)}ms p50=${summary.p50.toFixed(2)}ms p95=${summary.p95.toFixed(2)}ms p99=${summary.p99.toFixed(2)}ms`,
  );
  console.log(`throughput: ${throughput.toFixed(2)} events/sec`);
  console.log(
    `SLO: P50<=250ms ${summary.p50 <= 250 ? 'PASS' : 'FAIL'}, P95<=750ms ${summary.p95 <= 750 ? 'PASS' : 'FAIL'}, P99<=2000ms ${summary.p99 <= 2000 ? 'PASS' : 'FAIL'}`,
  );

  // Pure core component benchmark: no PostgreSQL and no notification adapter.
  const normalizeLatencies: number[] = [];
  const scoreLatencies: number[] = [];
  const fingerprintLatencies: number[] = [];
  const componentCount = Math.max(1000, count);
  for (let i = 0; i < componentCount; i++) {
    const event = createSyntheticEvent({
      sourceEventId: `component-${i}`,
      text: texts[i % texts.length]!,
    });

    let start = process.hrtime.bigint();
    const observation = normalizeEvent(event);
    let end = process.hrtime.bigint();
    normalizeLatencies.push(Number(end - start) / 1e6);

    const now = new Date();
    start = process.hrtime.bigint();
    scoreObservation(observation, now);
    end = process.hrtime.bigint();
    scoreLatencies.push(Number(end - start) / 1e6);

    const canonicalUrl =
      typeof observation.metadata['canonicalUrl'] === 'string'
        ? observation.metadata['canonicalUrl']
        : undefined;
    start = process.hrtime.bigint();
    dedup.computeFingerprints(observation.textNormalized, canonicalUrl);
    end = process.hrtime.bigint();
    fingerprintLatencies.push(Number(end - start) / 1e6);
  }
  printSummary('normalize', normalizeLatencies);
  const scoreSummary = summarize(scoreLatencies);
  printSummary('FastScore', scoreLatencies);
  printSummary('fingerprint/dedup preparation', fingerprintLatencies);
  console.log(`FastScore SLO: P95<10ms ${scoreSummary.p95 < 10 ? 'PASS' : 'FAIL'}`);
  console.log('external notification latency: not measured; FakeNotifier performs no network I/O');

  await pool.end();
}

void main().catch((err) => {
  console.error('benchmark failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
