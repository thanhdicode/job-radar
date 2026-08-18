import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import { createPool, OpportunityRepository, runMigrations } from '@job-radar/database';
import { ExactDedupEngine, SystemClock, type ProcessDeps } from '@job-radar/core';
import { createMetricsRegistry, createHotPathMetrics, createLogger } from '@job-radar/observability';
import { createBlueskyRuntime, BLUESKY_SOURCE_ID, type BlueskyRuntime } from '../../src/modules/connectors/bluesky/index.js';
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

/**
 * Minimal fake WebSocket that simulates the Jetstream: opens immediately,
 * emits queued messages, then stays open until closed.
 */
class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  readyState = FakeWebSocket.OPEN;
  url = '';
  onopen: ((ev?: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  private closed = false;
  private queue: string[] = [];

  constructor(url: string | URL) {
    this.url = String(url);
    setTimeout(() => {
      this.onopen?.();
      this.drain();
    }, 0);
  }

  send(): void {}

  close(code = 1000, reason = ''): void {
    if (this.closed) return;
    this.closed = true;
    this.readyState = FakeWebSocket.CLOSED;
    setTimeout(() => this.onclose?.({ code, reason, wasClean: true } as CloseEvent), 0);
  }

  enqueue(text: string): void {
    this.queue.push(text);
    this.drain();
  }

  private drain(): void {
    if (this.readyState !== FakeWebSocket.OPEN) return;
    while (this.queue.length > 0 && this.onmessage) {
      const text = this.queue.shift()!;
      this.onmessage({ data: text } as MessageEvent);
    }
  }
}

function jetstreamEvent(
  did: string,
  rkey: string,
  text: string,
  timeUs: number,
  createdAt = PUBLISHED,
): string {
  return JSON.stringify({
    did,
    time_us: timeUs,
    kind: 'commit',
    commit: {
      rev: 'rev-' + rkey,
      operation: 'create',
      collection: 'app.bsky.feed.post',
      rkey,
      record: {
        $type: 'app.bsky.feed.post',
        text,
        createdAt,
        langs: ['vi'],
      },
    },
  });
}

const HOT_TIME_US = Date.now() * 1000;
const HOT_EVENT = jetstreamEvent(
  'did:plc:buyer1',
  'hot-001',
  'Cần dev làm landing page bán hàng, cần gấp, inbox báo giá.',
  HOT_TIME_US,
);
const IRRELEVANT_EVENT = jetstreamEvent(
  'did:plc:edu1',
  'irrel-001',
  'Khóa học lập trình web miễn phí cho người mới bắt đầu.',
  HOT_TIME_US + 1,
);
const JOB_SEEKER_EVENT = jetstreamEvent(
  'did:plc:seeker1',
  'seeker-001',
  'Em nhận làm website giá sinh viên, đang tìm thêm job freelance, ai cần ib em.',
  HOT_TIME_US + 2,
);

function buildRuntime(wsImpl: typeof FakeWebSocket): BlueskyRuntime {
  const processDeps: ProcessDeps = {
    repo,
    dedup,
    notifier,
    clock,
    metrics,
    workspaceId: DEFAULT_WORKSPACE_ID,
  };
  return createBlueskyRuntime({
    config: {
      enabled: true,
      jetstreamUrls: ['wss://jetstream.test/subscribe'],
      maxEventBytes: 1024 * 1024,
      connectTimeoutMs: 1000,
      idleTimeoutMs: 30000,
      reconnectMinMs: 1000,
      reconnectMaxMs: 30000,
      cursorOverlapUs: 1000,
      replayEnabled: true,
      maxReconnectAttempts: 0,
      candidateGateEnabled: true,
    },
    pool,
    process: processDeps,
    metricsRegistry: registry,
    logger,
    autostart: false,
    webSocketImpl: wsImpl as unknown as typeof WebSocket,
  });
}

beforeAll(async () => {
  await runMigrations(DATABASE_URL);
  pool = new Pool({ connectionString: DATABASE_URL, application_name: 'job-radar-bluesky-e2e' });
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
  await pool.query('DELETE FROM connector_checkpoints WHERE source_id = $1', [BLUESKY_SOURCE_ID]);
});

describe('BLUESKY-E2E: vertical slice through real Phase 0 pipeline', () => {
  it('ingests a HOT buyer-intent post and alerts Telegram exactly once', async () => {
    const ws = FakeWebSocket;
    const runtime = buildRuntime(ws);
    await runtime.connector.start();

    // Push the hot post, an irrelevant education post, and a job-seeker post.
    const sock = (runtime.client as unknown as { ws: FakeWebSocket }).ws;
    sock.enqueue(HOT_EVENT);
    sock.enqueue(IRRELEVANT_EVENT);
    sock.enqueue(JOB_SEEKER_EVENT);

    // Allow the processing chain to drain.
    await new Promise((r) => setTimeout(r, 100));

    expect(notifier.callCount).toBe(1);
    const call = notifier.calls[0]!;
    expect(call.intent.connectorType).toBe('bluesky');
    expect(call.intent.sourceId).toBe(BLUESKY_SOURCE_ID);
    expect(['HOT', 'CRITICAL']).toContain(call.intent.band);
    // The OPEN POST button carries the safe bsky.app URL.
    const openButton = call.rendered.replyMarkup.inline_keyboard[0]!.find((b) => 'url' in b);
    expect(openButton).toBeDefined();
    if (openButton && 'url' in openButton) {
      expect(openButton.url).toContain('bsky.app/profile/');
      expect(openButton.url).toContain('/post/hot-001');
    }

    const obsCount = await repo.countObservations(BLUESKY_SOURCE_ID, 'at://did:plc:buyer1/app.bsky.feed.post/hot-001');
    expect(obsCount).toBe(1);

    await runtime.stop('test');
  });

  it('duplicate Jetstream event produces exactly one observation and one notification', async () => {
    const ws = FakeWebSocket;
    const runtime = buildRuntime(ws);
    await runtime.connector.start();

    const sock = (runtime.client as unknown as { ws: FakeWebSocket }).ws;
    sock.enqueue(HOT_EVENT);
    await new Promise((r) => setTimeout(r, 50));
    sock.enqueue(HOT_EVENT); // same event id
    await new Promise((r) => setTimeout(r, 50));

    expect(notifier.callCount).toBe(1);
    const obsCount = await repo.countObservations(BLUESKY_SOURCE_ID, 'at://did:plc:buyer1/app.bsky.feed.post/hot-001');
    expect(obsCount).toBe(1);

    await runtime.stop('test');
  });

  it('candidate-gated irrelevant events do not produce database records or notifications', async () => {
    const ws = FakeWebSocket;
    const runtime = buildRuntime(ws);
    await runtime.connector.start();

    const sock = (runtime.client as unknown as { ws: FakeWebSocket }).ws;
    sock.enqueue(IRRELEVANT_EVENT);
    sock.enqueue(JOB_SEEKER_EVENT);
    await new Promise((r) => setTimeout(r, 100));

    expect(notifier.callCount).toBe(0);
    const opportunities = await pool.query('SELECT id FROM opportunities');
    expect(opportunities.rowCount).toBe(0);

    await runtime.stop('test');
  });

  it('persists and reloads the Jetstream cursor across restarts', async () => {
    const ws1 = FakeWebSocket;
    const runtime1 = buildRuntime(ws1);
    await runtime1.connector.start();
    const sock1 = (runtime1.client as unknown as { ws: FakeWebSocket }).ws;
    sock1.enqueue(HOT_EVENT);
    await new Promise((r) => setTimeout(r, 100));
    await runtime1.stop('test');

    // Verify checkpoint persisted.
    const { rows } = await pool.query(
      'SELECT state_json FROM connector_checkpoints WHERE source_id = $1',
      [BLUESKY_SOURCE_ID],
    );
    expect(rows.length).toBe(1);
    const state = rows[0]!.state_json as { cursorUs?: number };
    expect(state.cursorUs).toBe(HOT_TIME_US);

    // New runtime should load the cursor.
    const ws2 = FakeWebSocket;
    const runtime2 = buildRuntime(ws2);
    await runtime2.connector.start();
    const cursor = (runtime2.connector as unknown as { deps: { cursor: { get: () => number | null } } }).deps.cursor.get();
    expect(cursor).toBe(HOT_TIME_US);
    await runtime2.stop('test');
  });

  it('malformed Jetstream payload does not crash the connector or reach ingestion', async () => {
    const ws = FakeWebSocket;
    const runtime = buildRuntime(ws);
    await runtime.connector.start();

    const sock = (runtime.client as unknown as { ws: FakeWebSocket }).ws;
    sock.enqueue('{not valid json');
    sock.enqueue(JSON.stringify({ kind: 'identity', did: 'did:plc:x', time_us: 1 }));
    sock.enqueue(HOT_EVENT);
    await new Promise((r) => setTimeout(r, 100));

    // The hot post still gets through despite prior malformed events.
    expect(notifier.callCount).toBe(1);
    await runtime.stop('test');
  });

  it('shutdown aborts the stream without hanging', async () => {
    const ws = FakeWebSocket;
    const runtime = buildRuntime(ws);
    await runtime.connector.start();
    const stopPromise = runtime.stop('test');
    const result = await Promise.race([
      stopPromise.then(() => 'stopped'),
      new Promise<string>((r) => setTimeout(() => r('timeout'), 2000)),
    ]);
    expect(result).toBe('stopped');
    expect(runtime.connector.getState()).toBe('STOPPED');
  });
});
