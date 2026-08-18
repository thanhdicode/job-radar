import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import pg from 'pg';
import { createPool, OpportunityRepository, runMigrations } from '@job-radar/database';
import { ExactDedupEngine, SystemClock, type ProcessDeps } from '@job-radar/core';
import { createHotPathMetrics, createLogger, createMetricsRegistry } from '@job-radar/observability';
import { FakeNotifier } from '../../src/modules/telegram/fake-notifier.js';
import { createXRuntime, X_SOURCE_ID, type XRuntime } from '../../src/modules/connectors/x/index.js';

const DEFAULT_WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';
const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://jobradar:jobradar_dev@localhost:5432/jobradar';

let pool: pg.Pool;
let repo: OpportunityRepository;
let notifier: FakeNotifier;

const registry = createMetricsRegistry();
const logger = createLogger({ level: 'silent' });
const clock = new SystemClock();
const dedup = new ExactDedupEngine();
const metrics = createHotPathMetrics(registry);

function streamLine(payload: unknown): string {
  return `${JSON.stringify(payload)}\n`;
}

function post(id: string, text: string, tag: string, history?: string[]): unknown {
  return {
    data: {
      id,
      text,
      author_id: `u${id}`,
      created_at: new Date(Date.now() - 5000).toISOString(),
      lang: text.startsWith('Cần') ? 'vi' : 'en',
      conversation_id: id,
      edit_history_tweet_ids: history ?? [id],
    },
    matching_rules: [{ id: `rule-${tag}`, tag }],
    includes: { users: [{ id: `u${id}`, username: `buyer_${id}`, name: `Buyer ${id}` }] },
  };
}

class MockXFetch {
  streamCalls = 0;
  rulePostCalls = 0;
  deletedIds: string[] = [];

  fetch = (async (input: string | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/2/tweets/search/stream/rules') && (!init?.method || init.method === 'GET')) {
      return new Response(JSON.stringify({
        data: [
          { id: 'foreign', value: '("foreign rule")', tag: 'otherapp:v1:rule' },
          { id: 'obsolete', value: '("old managed")', tag: 'jobradar:v1:old:web:01' },
        ],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (url.pathname.endsWith('/2/tweets/search/stream/rules') && init?.method === 'POST') {
      this.rulePostCalls++;
      const body = JSON.parse(String(init.body ?? '{}')) as { add?: Array<{ value: string; tag: string }>; delete?: { ids: string[] } };
      if (body.delete) this.deletedIds.push(...body.delete.ids);
      return new Response(JSON.stringify({
        data: body.add?.map((r, i) => ({ id: `added-${i}`, value: r.value, tag: r.tag })) ?? [],
        meta: { summary: { created: body.add?.length ?? 0, deleted: body.delete?.ids.length ?? 0 } },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (url.pathname.endsWith('/2/tweets/search/stream')) {
      this.streamCalls++;
      if (this.streamCalls === 2) {
        return new Response(JSON.stringify({ errors: [{ message: 'rate limited' }] }), {
          status: 429,
          headers: { 'retry-after': '1' },
        });
      }
      const encoder = new TextEncoder();
      const chunks = [
        streamLine(post('101', 'Cần người làm website bán hàng, budget 5tr, ib báo giá.', 'jobradar:v1:vi:web:01')),
        streamLine(post('102', 'Need a web developer to build a booking website. DM quote.', 'jobradar:v1:en:web:01')),
        streamLine(post('103', 'Website inspiration thread, no hiring request here.', 'jobradar:v1:en:web:01')),
        streamLine(post('102', 'Need a web developer to build a booking website. DM quote.', 'jobradar:v1:en:web:01')),
        streamLine(post('202', 'Need someone to build an automation tool for invoices. DM quote.', 'jobradar:v1:en:automation:01', ['201', '202'])),
        streamLine(post('203', 'Need someone to build an automation tool for invoices. DM quote.', 'jobradar:v1:en:automation:01', ['201', '202', '203'])),
        '{not-json\n',
        '\n',
      ].map((line) => encoder.encode(line));
      return new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(chunk);
          controller.close();
        },
      }), { status: 200 });
    }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
}

function buildRuntime(fetchImpl: typeof fetch): XRuntime {
  const processDeps: ProcessDeps = {
    repo,
    dedup,
    notifier,
    clock,
    metrics,
    workspaceId: DEFAULT_WORKSPACE_ID,
  };
  return createXRuntime({
    config: {
      enabled: true,
      bearerToken: 'valid-x-token-value',
      apiBaseUrl: 'https://api.x.test',
      streamConnectTimeoutMs: 1000,
      streamIdleTimeoutMs: 30000,
      streamMaxEventBytes: 1024 * 1024,
      reconnectMinMs: 10,
      reconnectMaxMs: 20,
      ruleReconcileOnStart: true,
      ruleNamespace: 'jobradar',
      maxActiveRules: 1000,
      maxRuleLength: 1024,
      dailyPostReadSoftLimit: 1000,
      dailyPostReadHardLimit: 2000,
      monthlyPostReadSoftLimit: 10000,
      monthlyPostReadHardLimit: 20000,
      costGuardEnabled: true,
      includeReplies: true,
      includeRetweets: false,
      languageMode: 'hint',
    },
    pool,
    process: processDeps,
    metricsRegistry: registry,
    logger,
    fetchImpl,
    autostart: false,
  });
}

beforeAll(async () => {
  await runMigrations(DATABASE_URL);
  pool = createPool({ connectionString: DATABASE_URL, min: 1, max: 5 });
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
  await pool.query('DELETE FROM connector_usage_state WHERE source_id = $1', [X_SOURCE_ID]);
});

describe('X-E2E: filtered stream through real pipeline', () => {
  it('reconciles managed rules, survives malformed/keepalive/reset/rate-limit, and alerts once per logical post', async () => {
    const mock = new MockXFetch();
    const runtime = buildRuntime(mock.fetch);
    await runtime.connector.start();
    await new Promise((r) => setTimeout(r, 600));

    expect(mock.deletedIds).toEqual(['obsolete']);
    expect(mock.rulePostCalls).toBeGreaterThanOrEqual(2);
    expect(notifier.callCount).toBe(3);
    expect(notifier.calls.map((c) => c.intent.connectorType).every((t) => t === 'x')).toBe(true);
    expect(await repo.countObservations(X_SOURCE_ID, '102')).toBe(1);
    expect(await repo.countObservations(X_SOURCE_ID, '201')).toBe(1);
    expect(runtime.connector.health().state).toBe('RATE_LIMITED');

    await runtime.stop('test');
    expect(runtime.connector.getState()).toBe('STOPPED');
  });
});

