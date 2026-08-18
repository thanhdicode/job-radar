import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import { createPool, OpportunityRepository, runMigrations } from '@job-radar/database';
import { ExactDedupEngine, SystemClock, type ProcessDeps } from '@job-radar/core';
import { createMetricsRegistry, createHotPathMetrics, createLogger } from '@job-radar/observability';
import { createMastodonRuntime, MASTODON_SOURCE_ID, type MastodonRuntime } from '../../src/modules/connectors/mastodon/index.js';
import { FakeNotifier } from '../../src/modules/telegram/fake-notifier.js';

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

const PUBLISHED = new Date(Date.now() - 60_000).toISOString();

function mastodonStatus(
  id: string,
  contentHtml: string,
  uri: string,
  url: string,
  acct = 'buyer@mastodon.test',
): string {
  return JSON.stringify({
    id,
    uri,
    url,
    content: contentHtml,
    created_at: PUBLISHED,
    language: 'vi',
    visibility: 'public',
    account: { id: 'acct-' + id, acct, display_name: 'Test User' },
    tags: [{ name: 'freelance' }],
  });
}

const HOT_STATUS = mastodonStatus(
  'hot-001',
  '<p>Cần dev làm landing page bán hàng, cần gấp, inbox báo giá.</p>',
  'https://mastodon.test/users/buyer/statuses/hot-001',
  'https://mastodon.test/@buyer/hot-001',
);
const IRRELEVANT_STATUS = mastodonStatus(
  'irrel-001',
  '<p>Khóa học lập trình web miễn phí cho người mới.</p>',
  'https://mastodon.test/users/edu/statuses/irrel-001',
  'https://mastodon.test/@edu/irrel-001',
  'edu@mastodon.test',
);
const JOB_SEEKER_STATUS = mastodonStatus(
  'seeker-001',
  '<p>Em nhận làm website giá sinh viên, đang tìm job freelance, ai cần ib.</p>',
  'https://mastodon.test/users/seeker/statuses/seeker-001',
  'https://mastodon.test/@seeker/seeker-001',
  'seeker@mastodon.test',
);

/**
 * Build a fetch implementation that returns an open SSE stream emitting the
 * provided status payloads, then staying open.
 */
function mockMastodonFetch(statuses: string[]): typeof fetch {
  const encoder = new TextEncoder();
  let emitted = false;
  return (async (input: URL | string) => {
    const u = new URL(String(input));
    if (u.pathname.endsWith('/api/v1/instance')) {
      return new Response(
        JSON.stringify({ urls: { streaming_api: 'https://mastodon.test/api/v1/streaming' } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    // SSE streaming endpoint.
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        if (!emitted) {
          for (const s of statuses) {
            controller.enqueue(encoder.encode(`data: ${s}\n\n`));
          }
          emitted = true;
        }
        // Keep the stream open so the connector stays connected.
      },
    });
    return new Response(stream, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    });
  }) as unknown as typeof fetch;
}

function buildRuntime(fetchImpl: typeof fetch): MastodonRuntime {
  const processDeps: ProcessDeps = {
    repo,
    dedup,
    notifier,
    clock,
    metrics,
    workspaceId: DEFAULT_WORKSPACE_ID,
  };
  return createMastodonRuntime({
    config: {
      enabled: true,
      instances: [
        {
          id: 'mastodon-test',
          baseUrl: 'https://mastodon.test',
          accessToken: 'test-token',
          streams: ['public'],
          enabled: true,
        },
      ],
      connectTimeoutMs: 1000,
      idleTimeoutMs: 30000,
      reconnectMinMs: 1000,
      reconnectMaxMs: 30000,
      maxEventBytes: 1024 * 1024,
      discoveryTimeoutMs: 5000,
      includeReblogs: false,
      candidateGateEnabled: true,
    },
    pool,
    process: processDeps,
    metricsRegistry: registry,
    logger,
    autostart: false,
    fetchImpl,
  });
}

beforeAll(async () => {
  await runMigrations(DATABASE_URL);
  pool = new Pool({ connectionString: DATABASE_URL, application_name: 'job-radar-mastodon-e2e' });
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
  await pool.query('DELETE FROM connector_checkpoints WHERE source_id = $1', [MASTODON_SOURCE_ID]);
});

describe('MASTODON-E2E: vertical slice through real Phase 0 pipeline', () => {
  it('ingests a HOT buyer-intent status and alerts Telegram exactly once', async () => {
    const runtime = buildRuntime(mockMastodonFetch([HOT_STATUS, IRRELEVANT_STATUS, JOB_SEEKER_STATUS]));
    await runtime.connector.start();
    await new Promise((r) => setTimeout(r, 200));

    expect(notifier.callCount).toBe(1);
    const call = notifier.calls[0]!;
    expect(call.intent.connectorType).toBe('mastodon');
    expect(call.intent.sourceId).toBe(MASTODON_SOURCE_ID);
    expect(['HOT', 'CRITICAL']).toContain(call.intent.band);
    // The OPEN POST button carries the safe Mastodon URL.
    const openButton = call.rendered.replyMarkup.inline_keyboard[0]!.find((b) => 'url' in b);
    expect(openButton).toBeDefined();
    if (openButton && 'url' in openButton) {
      expect(openButton.url).toBe('https://mastodon.test/@buyer/hot-001');
    }

    const obsCount = await repo.countObservations(
      MASTODON_SOURCE_ID,
      'https://mastodon.test/users/buyer/statuses/hot-001',
    );
    expect(obsCount).toBe(1);

    await runtime.stop('test');
  });

  it('candidate-gated irrelevant statuses do not produce database records or notifications', async () => {
    const runtime = buildRuntime(mockMastodonFetch([IRRELEVANT_STATUS, JOB_SEEKER_STATUS]));
    await runtime.connector.start();
    await new Promise((r) => setTimeout(r, 200));

    expect(notifier.callCount).toBe(0);
    const opportunities = await pool.query('SELECT id FROM opportunities');
    expect(opportunities.rowCount).toBe(0);

    await runtime.stop('test');
  });

  it('duplicate status produces exactly one observation and one notification', async () => {
    const runtime = buildRuntime(mockMastodonFetch([HOT_STATUS, HOT_STATUS]));
    await runtime.connector.start();
    await new Promise((r) => setTimeout(r, 200));

    expect(notifier.callCount).toBe(1);
    const obsCount = await repo.countObservations(
      MASTODON_SOURCE_ID,
      'https://mastodon.test/users/buyer/statuses/hot-001',
    );
    expect(obsCount).toBe(1);

    await runtime.stop('test');
  });

  it('malformed SSE payload does not crash the connector or reach ingestion', async () => {
    const fetchImpl = (async (input: URL | string) => {
      const u = new URL(String(input));
      if (u.pathname.endsWith('/api/v1/instance')) {
        return new Response(
          JSON.stringify({ urls: { streaming_api: 'https://mastodon.test/api/v1/streaming' } }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode('data: {not valid json\n\n'));
          controller.enqueue(encoder.encode(`data: ${HOT_STATUS}\n\n`));
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    }) as unknown as typeof fetch;

    const runtime = buildRuntime(fetchImpl);
    await runtime.connector.start();
    await new Promise((r) => setTimeout(r, 200));

    // The hot post still gets through despite the prior malformed event.
    expect(notifier.callCount).toBe(1);
    await runtime.stop('test');
  });

  it('shutdown aborts the stream without hanging', async () => {
    const runtime = buildRuntime(mockMastodonFetch([]));
    await runtime.connector.start();
    await new Promise((r) => setTimeout(r, 100));
    const stopPromise = runtime.stop('test');
    const result = await Promise.race([
      stopPromise.then(() => 'stopped'),
      new Promise<string>((r) => setTimeout(() => r('timeout'), 2000)),
    ]);
    expect(result).toBe('stopped');
    expect(runtime.connector.getState()).toBe('STOPPED');
  });

  it('persists per-instance checkpoint after processing an event', async () => {
    const runtime = buildRuntime(mockMastodonFetch([HOT_STATUS]));
    await runtime.connector.start();
    await new Promise((r) => setTimeout(r, 200));
    await runtime.stop('test');

    const { rows } = await pool.query(
      'SELECT state_json FROM connector_checkpoints WHERE source_id = $1',
      [MASTODON_SOURCE_ID],
    );
    expect(rows.length).toBe(1);
    const state = rows[0]!.state_json as { instances?: Record<string, unknown> };
    expect(state.instances).toBeDefined();
    expect(state.instances!['mastodon-test']).toBeDefined();
  });
});
