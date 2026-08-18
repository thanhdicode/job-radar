import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import { createPool, OpportunityRepository, runMigrations } from '@job-radar/database';
import { ExactDedupEngine, SystemClock, processOpportunity, type ProcessDeps } from '@job-radar/core';
import { createMetricsRegistry, createHotPathMetrics } from '@job-radar/observability';
import { createLogger } from '@job-radar/observability';
import {
  createThreadsRuntime,
  THREADS_SOURCE_ID,
  type ThreadsRuntime,
} from '../../src/modules/connectors/threads/index.js';
import type { ThreadsQuery } from '../../src/modules/connectors/threads/threads-query-set.js';
import { FakeNotifier } from '../../src/modules/telegram/fake-notifier.js';
import { isSafeUrl } from '../../src/modules/telegram/renderer.js';

const { Pool } = pg;
const DEFAULT_WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';
const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://jobradar:jobradar_dev@localhost:5432/jobradar';

let pool: pg.Pool;
let repo: OpportunityRepository;
let notifier: FakeNotifier;
const clock = new SystemClock();
const registry = createMetricsRegistry();
const metrics = createHotPathMetrics(registry);
const dedup = new ExactDedupEngine();
const logger = createLogger({ level: 'silent' });

// Custom query set for deterministic E2E: two queries that will both return the
// same hot post to exercise cross-query dedup.
const E2E_QUERIES: ThreadsQuery[] = [
  { id: 'q-e2e-web', text: 'cần người làm website', language: 'vi' },
  { id: 'q-e2e-fl', text: 'tìm freelancer', language: 'vi' },
];

const NOW = new Date('2026-08-12T09:00:00Z');
const PUBLISHED = new Date(NOW.getTime() - 60_000); // 1 min ago -> freshness 5

function threadsResponse(data: unknown[]): Response {
  return new Response(JSON.stringify({ data, paging: { cursors: { after: 'a' } } }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function post(id: string, text: string, permalink: string, username = 'buyer'): unknown {
  return {
    id,
    text,
    media_type: 'TEXT',
    media_product_type: 'THREADS',
    permalink,
    timestamp: PUBLISHED.toISOString().replace('.000Z', '+0000'),
    username,
    shortcode: id,
    has_replies: false,
    is_quote_post: false,
    is_reply: false,
  };
}

const HOT_POST = post(
  'threads-e2e-hot-001',
  'Cần người làm landing page bán hàng, cần gấp, inbox báo giá.',
  'https://www.threads.net/@buyer/post/hot001',
);
const IRRELEVANT_POST = post(
  'threads-e2e-irrel-001',
  'Khóa học build landing page từ A-Z. Học lập trình web miễn phí.',
  'https://www.threads.net/@edu/post/irrel001',
  'edu',
);

// Mock Threads API: returns the hot post for BOTH queries (cross-query dup),
// plus the irrelevant post only for the first query.
function mockThreadsFetch(): typeof fetch {
  return (async (input: URL | string) => {
    const u = new URL(String(input));
    const q = u.searchParams.get('q') ?? '';
    if (q === 'cần người làm website') {
      return threadsResponse([HOT_POST, IRRELEVANT_POST]);
    }
    if (q === 'tìm freelancer') {
      return threadsResponse([HOT_POST]);
    }
    return threadsResponse([]);
  }) as unknown as typeof fetch;
}

function buildRuntime(): ThreadsRuntime {
  const processDeps: ProcessDeps = {
    repo,
    dedup,
    notifier,
    clock,
    metrics,
    workspaceId: DEFAULT_WORKSPACE_ID,
  };
  return createThreadsRuntime({
    config: {
      enabled: true,
      accessToken: 'e2e-mock-token-123456',
      apiBaseUrl: 'https://graph.threads.net',
      apiVersion: 'v1.0',
      searchIntervalMs: 60000,
      searchLimit: 25,
      maxConcurrentQueries: 2,
      requestTimeoutMs: 5000,
      queryLookbackSeconds: 300,
      maxRetries: 1,
    },
    pool,
    process: processDeps,
    metricsRegistry: registry,
    logger,
    queries: E2E_QUERIES,
    fetchImpl: mockThreadsFetch(),
    autostart: false,
  });
}

beforeAll(async () => {
  await runMigrations(DATABASE_URL);
  pool = new Pool({ connectionString: DATABASE_URL, application_name: 'job-radar-threads-e2e' });
  repo = new OpportunityRepository(pool);
});

afterAll(async () => {
  if (pool) await pool.end();
});

beforeEach(async () => {
  notifier = new FakeNotifier();
  await pool.query('DELETE FROM notifications');
  await pool.query('DELETE FROM score_results');
  await pool.query('DELETE FROM feedback');
  await pool.query('DELETE FROM opportunity_status_events');
  await pool.query('DELETE FROM observations');
  await pool.query('DELETE FROM opportunities');
  await pool.query('DELETE FROM connector_checkpoints WHERE source_id = $1', [THREADS_SOURCE_ID]);
});

describe('THREADS-E2E: vertical slice through real Phase 0 pipeline', () => {
  it('ingests a HOT buyer-intent post and alerts Telegram with a safe permalink', async () => {
    const runtime = buildRuntime();
    const result = await runtime.connector.runQuery(E2E_QUERIES[0]!, runtime.scheduler.signal);

    expect(result.fetched).toBe(2);
    // Hot post must be alerted; irrelevant post must not.
    const alerted = result.results.filter((r) => r.outcome === 'CREATED_AND_ALERTED');
    expect(alerted).toHaveLength(1);
    expect(['HOT', 'CRITICAL']).toContain(alerted[0]!.score.band);
    expect(alerted[0]!.observation.sourceEventId).toBe('threads-e2e-hot-001');
    expect(alerted[0]!.observation.connectorType).toBe('threads');

    // FakeNotifier received exactly one alert with the Threads permalink.
    expect(notifier.callCount).toBe(1);
    const call = notifier.calls[0]!;
    expect(call.intent.connectorType).toBe('threads');
    expect(call.intent.openAction.kind).toBe('url');
    if (call.intent.openAction.kind === 'url') {
      expect(call.intent.openAction.url).toBe('https://www.threads.net/@buyer/post/hot001');
      expect(isSafeUrl(call.intent.openAction.url)).toBe(true);
    }
    // The rendered OPEN POST button carries the safe Threads URL.
    const openButton = call.rendered.replyMarkup.inline_keyboard[0]!.find((b) => 'url' in b);
    expect(openButton).toBeDefined();
    if (openButton && 'url' in openButton) {
      expect(openButton.url).toBe('https://www.threads.net/@buyer/post/hot001');
    }

    // Irrelevant (education) post is suppressed and produces no alert.
    const suppressed = result.results.find(
      (r) => r.observation.sourceEventId === 'threads-e2e-irrel-001',
    );
    expect(suppressed).toBeDefined();
    expect(suppressed!.score.suppressed).toBe(true);
    expect(suppressed!.outcome).not.toBe('CREATED_AND_ALERTED');

    // DB persistence via the real repository.
    const obsCount = await repo.countObservations(THREADS_SOURCE_ID, 'threads-e2e-hot-001');
    expect(obsCount).toBe(1);
  });

  it('same Threads post returned by two queries creates exactly one notification', async () => {
    const runtime = buildRuntime();
    const r1 = await runtime.connector.runQuery(E2E_QUERIES[0]!, runtime.scheduler.signal);
    const r2 = await runtime.connector.runQuery(E2E_QUERIES[1]!, runtime.scheduler.signal);

    // First query alerts the hot post; second query sees it as a duplicate observation.
    expect(notifier.callCount).toBe(1);
    const dupResult = r2.results.find((r) => r.observation.sourceEventId === 'threads-e2e-hot-001');
    expect(dupResult).toBeDefined();
    expect(dupResult!.outcome).toBe('DUPLICATE_OBSERVATION');

    // Only one observation row for the hot post across both queries.
    const obsCount = await repo.countObservations(THREADS_SOURCE_ID, 'threads-e2e-hot-001');
    expect(obsCount).toBe(1);
    // Query evidence retained in metadata: the in-memory observation for the
    // duplicate run carries the discovering query of that run. The persisted
    // observation row remains unique; first-insert wins the primary data.
    const inMemTags = dupResult!.observation.metadata['queryTags'];
    expect(Array.isArray(inMemTags)).toBe(true);
    expect((inMemTags as string[]).length).toBeGreaterThan(0);
    expect(E2E_QUERIES.some((q) => (inMemTags as string[]).includes(q.id))).toBe(true);
  });

  it('replaying the same posts after a simulated restart creates no duplicate alerts', async () => {
    // First "run" — ingest everything.
    const runtime1 = buildRuntime();
    await runtime1.connector.runQuery(E2E_QUERIES[0]!, runtime1.scheduler.signal);
    await runtime1.connector.runQuery(E2E_QUERIES[1]!, runtime1.scheduler.signal);
    expect(notifier.callCount).toBe(1);

    // Simulate restart: brand-new runtime (fresh in-memory state) but the same
    // DB checkpoint and idempotency protect downstream processing.
    const runtime2 = buildRuntime();
    await runtime2.connector.runQuery(E2E_QUERIES[0]!, runtime2.scheduler.signal);
    await runtime2.connector.runQuery(E2E_QUERIES[1]!, runtime2.scheduler.signal);

    // No duplicate notifications.
    expect(notifier.callCount).toBe(1);
    const obsCount = await repo.countObservations(THREADS_SOURCE_ID, 'threads-e2e-hot-001');
    expect(obsCount).toBe(1);
  });

  it('advances the per-query watermark and persists it to the checkpoint table', async () => {
    const runtime = buildRuntime();
    await runtime.connector.runQuery(E2E_QUERIES[0]!, runtime.scheduler.signal);
    const { rows } = await pool.query(
      'SELECT state_json, high_water_timestamp FROM connector_checkpoints WHERE source_id = $1',
      [THREADS_SOURCE_ID],
    );
    expect(rows.length).toBe(1);
    const state = rows[0]!.state_json as { queries?: Record<string, unknown> };
    expect(state.queries).toBeDefined();
    expect(state.queries!['q-e2e-web']).toBeDefined();
    expect(rows[0]!.high_water_timestamp).not.toBeNull();
  });

  it('connector health transitions to RUNNING after a successful query', async () => {
    const runtime = buildRuntime();
    expect(runtime.connector.getState()).toBe('STARTING');
    await runtime.connector.runQuery(E2E_QUERIES[0]!, runtime.scheduler.signal);
    const health = runtime.connector.health();
    expect(health.state).toBe('RUNNING');
    expect(health.sourceId).toBe(THREADS_SOURCE_ID);
    expect(health.lastSuccessAt).not.toBeNull();
  });

  it('connector health transitions to AUTH_REQUIRED on a 401 and does not alert', async () => {
    const authFailingFetch = (async () =>
      new Response(JSON.stringify({ error: { message: 'invalid' } }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      })) as unknown as typeof fetch;

    const processDeps: ProcessDeps = {
      repo, dedup, notifier, clock, metrics, workspaceId: DEFAULT_WORKSPACE_ID,
    };
    const runtime = createThreadsRuntime({
      config: {
        enabled: true,
        accessToken: 'bad-token',
        apiBaseUrl: 'https://graph.threads.net',
        apiVersion: 'v1.0',
        searchIntervalMs: 60000,
        searchLimit: 25,
        maxConcurrentQueries: 1,
        requestTimeoutMs: 5000,
        queryLookbackSeconds: 300,
        maxRetries: 0,
      },
      pool,
      process: processDeps,
      metricsRegistry: registry,
      logger,
      queries: [E2E_QUERIES[0]!],
      fetchImpl: authFailingFetch,
      autostart: false,
    });

    await expect(
      runtime.connector.runQuery(E2E_QUERIES[0]!, runtime.scheduler.signal),
    ).rejects.toMatchObject({ info: { category: 'AUTH_INVALID' } });

    expect(runtime.connector.health().state).toBe('AUTH_REQUIRED');
    expect(notifier.callCount).toBe(0);
  });

  it('a malformed Threads response does not crash the connector and is classified', async () => {
    const malformedFetch = (async () =>
      new Response(JSON.stringify({ unexpected: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as unknown as typeof fetch;

    const processDeps: ProcessDeps = {
      repo, dedup, notifier, clock, metrics, workspaceId: DEFAULT_WORKSPACE_ID,
    };
    const runtime = createThreadsRuntime({
      config: {
        enabled: true,
        accessToken: 'x',
        apiBaseUrl: 'https://graph.threads.net',
        apiVersion: 'v1.0',
        searchIntervalMs: 60000,
        searchLimit: 25,
        maxConcurrentQueries: 1,
        requestTimeoutMs: 5000,
        queryLookbackSeconds: 300,
        maxRetries: 0,
      },
      pool,
      process: processDeps,
      metricsRegistry: registry,
      logger,
      queries: [E2E_QUERIES[0]!],
      fetchImpl: malformedFetch,
      autostart: false,
    });

    await expect(
      runtime.connector.runQuery(E2E_QUERIES[0]!, runtime.scheduler.signal),
    ).rejects.toMatchObject({ info: { category: 'PARSER_SCHEMA' } });
    expect(runtime.connector.health().state).toBe('DEGRADED');
    expect(notifier.callCount).toBe(0);
  });
});

describe('THREADS-E2E: scheduler-driven round integrates with the real pipeline', () => {
  it('one scheduler round ingests the hot post and alerts exactly once', async () => {
    const runtime = buildRuntime();
    runtime.start();
    // Wait long enough for one round (queries are fast; interval is large).
    await new Promise((r) => setTimeout(r, 300));
    await runtime.stop('test');

    expect(notifier.callCount).toBe(1);
    const obsCount = await repo.countObservations(THREADS_SOURCE_ID, 'threads-e2e-hot-001');
    expect(obsCount).toBe(1);
    expect(runtime.scheduler.health().roundsCompleted).toBeGreaterThanOrEqual(1);
    expect(runtime.connector.health().state).toBe('STOPPED');
  });
});

describe('THREADS-E2E: scoring integration against current FastScore config', () => {
  it('the example relevant Vietnamese post scores HOT/CRITICAL via the core engine', async () => {
    const event = {
      schemaVersion: 1 as const,
      connectorType: 'threads' as const,
      sourceId: THREADS_SOURCE_ID,
      sourceEventId: 'threads-score-001',
      sourcePublishedAt: PUBLISHED.toISOString(),
      connectorReceivedAt: new Date().toISOString(),
      content: {
        textOriginal:
          'Cần người làm landing page bán hàng, cần gấp, inbox báo giá.',
        canonicalUrl: 'https://www.threads.net/@buyer/post/score001',
      },
      platform: { rawType: 'TEXT', queryTags: ['q-e2e-web'], parserVersion: 'threads-1.0.0' },
      author: { username: 'buyer' },
    };
    const result = await processOpportunity(event, {
      repo, dedup, notifier, clock, metrics, workspaceId: DEFAULT_WORKSPACE_ID,
    });
    expect(['HOT', 'CRITICAL']).toContain(result.score.band);
    expect(result.outcome).toBe('CREATED_AND_ALERTED');
  });

  it('an irrelevant job-seeker post does not become a hot lead', async () => {
    const event = {
      schemaVersion: 1 as const,
      connectorType: 'threads' as const,
      sourceId: THREADS_SOURCE_ID,
      sourceEventId: 'threads-score-002',
      sourcePublishedAt: PUBLISHED.toISOString(),
      connectorReceivedAt: new Date().toISOString(),
      content: {
        textOriginal:
          'Em nhận làm website giá sinh viên, đang tìm thêm job freelance, ai cần ib em.',
      },
      platform: { rawType: 'TEXT', queryTags: ['q-e2e-web'], parserVersion: 'threads-1.0.0' },
      author: { username: 'student' },
    };
    const result = await processOpportunity(event, {
      repo, dedup, notifier, clock, metrics, workspaceId: DEFAULT_WORKSPACE_ID,
    });
    expect(result.score.suppressed).toBe(true);
    expect(result.outcome).not.toBe('CREATED_AND_ALERTED');
  });
});
