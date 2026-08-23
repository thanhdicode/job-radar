/**
 * E2E verification: cross-source dedup merge against real PostgreSQL.
 * Run: DATABASE_URL=... npx tsx test/e2e-dedup-merge.ts
 */
import { createPool, OpportunityRepository } from '@job-radar/database';
import { ExactDedupEngine, SystemClock, processOpportunity } from '@job-radar/core';
import { createLogger, createMetricsRegistry, createHotPathMetrics } from '@job-radar/observability';
import { FakeNotifier } from '../src/modules/telegram/fake-notifier.js';
import type { RawOpportunityEvent } from '@job-radar/contracts';

const WS = '00000000-0000-0000-0000-000000000001';
const ATS_SOURCE = '00000000-0000-0000-0000-000000000041';
const JOBBOARD_SOURCE = '00000000-0000-0000-0000-000000000039';

function makeEvent(opts: {
  connectorType: RawOpportunityEvent['connectorType'];
  sourceId: string;
  eventId: string;
  company?: string;
  title: string;
  text: string;
  url: string;
  publishedAt: string;
}): RawOpportunityEvent {
  return {
    schemaVersion: 1,
    connectorType: opts.connectorType,
    sourceId: opts.sourceId,
    sourceEventId: opts.eventId,
    sourcePublishedAt: opts.publishedAt,
    connectorReceivedAt: new Date().toISOString(),
    ...(opts.company ? { author: { platformId: opts.company, displayName: opts.company } } : {}),
    content: {
      textOriginal: opts.text,
      title: opts.title,
      canonicalUrl: opts.url,
      openAction: { kind: 'url', url: opts.url },
    },
    platform: { rawType: opts.connectorType, queryTags: ['test'], parserVersion: 'e2e-test' },
  };
}

async function main(): Promise<void> {
  const pool = createPool({ connectionString: process.env.DATABASE_URL!, min: 1, max: 4 });
  const repo = new OpportunityRepository(pool);
  const notifier = new FakeNotifier();
  const logger = createLogger({ level: 'silent' });
  const registry = createMetricsRegistry();

  const processDeps = {
    repo,
    dedup: new ExactDedupEngine(),
    notifier,
    clock: new SystemClock(),
    metrics: createHotPathMetrics(registry),
    workspaceId: WS,
    dedupMergeWindowSeconds: 30 * 24 * 3600,
  };

  // Clean slate for this test's events
  await pool.query(`DELETE FROM opportunities WHERE dedup_key IS NOT NULL AND workspace_id = $1`, [WS]);

  // --- Board 1: Greenhouse posting (ATS) ---
  const gh = makeEvent({
    connectorType: 'ats',
    sourceId: ATS_SOURCE,
    eventId: 'greenhouse:acme:e2e-senior-react',
    company: 'Acme Corp',
    title: 'Senior React Developer (Remote)',
    text: 'Senior React Developer (Remote)\n\nCần người làm website dashboard bằng React ngay. Budget 20 triệu, nhắn mình trực tiếp để trao đổi.',
    url: 'https://boards.greenhouse.io/acme/jobs/9001',
    publishedAt: new Date(Date.now() - 3600_000).toISOString(),
  });
  const r1 = await processOpportunity(gh, processDeps);

  // --- Board 2: Remotive cross-post (different wording, same job) ---
  const rem = makeEvent({
    connectorType: 'jobboard',
    sourceId: JOBBOARD_SOURCE,
    eventId: 'remotive:e2e-999',
    company: 'acme corp.',
    title: '[Hiring] Senior React Developer - Remote',
    text: '[Hiring] Senior React Developer - Remote\n\nCan nguoi lam dashboard React, luong thoa thuan, lien he gap.',
    url: 'https://remotive.com/jobs/e2e-999',
    publishedAt: new Date(Date.now() - 1800_000).toISOString(),
  });
  const r2 = await processOpportunity(rem, processDeps);

  // --- Board 3: RSS repost of board 1 URL (exact same URL → ref dedup) ---
  const rss = makeEvent({
    connectorType: 'rss',
    sourceId: '00000000-0000-0000-0000-000000000037',
    eventId: 'rss:e2e-777',
    company: 'Acme Corp',
    title: 'Senior React Developer',
    text: 'Senior React Developer — can nguoi lam remote tai Acme.',
    url: 'https://boards.greenhouse.io/acme/jobs/9001',
    publishedAt: new Date().toISOString(),
  });
  const r3 = await processOpportunity(rss, processDeps);

  console.log('--- RESULTS ---');
  console.log('r1 outcome:', r1.outcome, '| band:', r1.score.band, '| opp:', r1.opportunityId.slice(0, 8), '| alerted:', r1.notificationIntent ? true : false);
  console.log('r2 outcome:', r2.outcome, '| merged into:', r2.opportunityId.slice(0, 8));
  console.log('r3 outcome:', r3.outcome, '| merged into:', r3.opportunityId.slice(0, 8));
  console.log('same opportunity:', r1.opportunityId === r2.opportunityId && r1.opportunityId === r3.opportunityId);
  console.log('alerts sent:', notifier.calls.length);

  const db = await pool.query(
    `SELECT
       (SELECT count(*) FROM opportunities WHERE id = $1) AS opps,
       (SELECT count(*) FROM observations WHERE opportunity_id = $1) AS obs,
       (SELECT count(*) FROM notifications WHERE opportunity_id = $1) AS notifs,
       (SELECT source_refs FROM opportunities WHERE id = $1) AS refs`,
    [r1.opportunityId],
  );
  const row = db.rows[0]!;
  console.log('DB check → opportunities:', row.opps, '| observations:', row.obs, '| notifications:', row.notifs);
  console.log('source_refs:', JSON.stringify(row.refs));

  // Dedup invariants (band-independent):
  //  - all three events collapse to ONE opportunity
  //  - three observations attach to it
  //  - at most ONE notification ever (r1 only; merges never alert)
  //  - source_refs records distinct boards (URL-level dedup: 2 refs for 3 events)
  const alerted = r1.notificationIntent !== undefined;
  const expectedNotifs = alerted ? 1 : 0;
  const checks = {
    oneOpp: Number(row.opps) === 1,
    threeObs: Number(row.obs) === 3,
    notifsMatch: Number(row.notifs) === expectedNotifs,
    alertsMatch: notifier.calls.length === expectedNotifs,
    twoRefs: Array.isArray(row.refs) && row.refs.length === 2,
  };
  console.log('checks:', JSON.stringify(checks));
  const pass = Object.values(checks).every(Boolean);

  console.log(pass ? '\n✅ E2E MERGE TEST PASS' : '\n❌ E2E MERGE TEST FAIL');
  await pool.end();
  process.exit(pass ? 0 : 1);
}

void main().catch((err) => {
  console.error('e2e error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
