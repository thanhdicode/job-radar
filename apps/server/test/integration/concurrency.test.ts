import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import { createPool, OpportunityRepository, runMigrations } from '@job-radar/database';
import { ExactDedupEngine, SystemClock, processOpportunity } from '@job-radar/core';
import { createSyntheticEvent, SYNTHETIC_SOURCE_ID } from '../../src/modules/connectors/synthetic.js';
import { FakeNotifier } from '../../src/modules/telegram/fake-notifier.js';
import { createMetricsRegistry, createHotPathMetrics } from '@job-radar/observability';

const { Pool } = pg;
const DEFAULT_WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';
const SECOND_SYNTHETIC_SOURCE_ID = '00000000-0000-0000-0000-000000000011';
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://jobradar:jobradar_dev@localhost:5432/jobradar';

let pool: pg.Pool;
let repo: OpportunityRepository;
let notifier: FakeNotifier;
const clock = new SystemClock();
const registry = createMetricsRegistry();
const metrics = createHotPathMetrics(registry);
const dedup = new ExactDedupEngine();

beforeAll(async () => {
  await runMigrations(DATABASE_URL);
  pool = new Pool({ connectionString: DATABASE_URL, application_name: 'job-radar-test' });
  repo = new OpportunityRepository(pool);
  await pool.query(
    `INSERT INTO sources (id, workspace_id, connector_type, name, enabled, status, access_basis)
     VALUES ($1, $2, 'synthetic', 'Synthetic Source B', true, 'RUNNING', 'test_fixture')
     ON CONFLICT (id) DO NOTHING`,
    [SECOND_SYNTHETIC_SOURCE_ID, DEFAULT_WORKSPACE_ID],
  );
});

afterAll(async () => {
  if (pool) await pool.end();
});

beforeEach(async () => {
  notifier = new FakeNotifier();
  // Clean observations and related tables for a fresh test.
  await pool.query('DELETE FROM notifications');
  await pool.query('DELETE FROM score_results');
  await pool.query('DELETE FROM feedback');
  await pool.query('DELETE FROM opportunity_status_events');
  await pool.query('DELETE FROM observations');
  await pool.query('DELETE FROM opportunities');
});

describe('CORE-03: concurrent same-event idempotency', () => {
  it('100 concurrent calls with same sourceEventId produce one observation, one notification, one notifier call', async () => {
    const sourceEventId = 'concurrent-test-001';
    const events = Array.from({ length: 100 }, () =>
      createSyntheticEvent({
        fixtureId: 'hot-vi-001',
        sourceEventId,
      }),
    );

    const results = await Promise.all(
      events.map((event) =>
        processOpportunity(event, {
          repo,
          dedup,
          notifier,
          clock,
          metrics,
          workspaceId: DEFAULT_WORKSPACE_ID,
        }),
      ),
    );

    const alerted = results.filter((r) => r.outcome === 'CREATED_AND_ALERTED');
    const duplicates = results.filter((r) => r.outcome === 'DUPLICATE_OBSERVATION');

    // Exactly one alert
    expect(alerted).toHaveLength(1);
    // The rest are duplicates
    expect(duplicates).toHaveLength(99);

    // Notifier called exactly once
    expect(notifier.callCount).toBe(1);

    // DB assertions
    const obsCount = await repo.countObservations(SYNTHETIC_SOURCE_ID, sourceEventId);
    expect(obsCount).toBe(1);

    const opportunityId = alerted[0]!.opportunityId;
    const notifCount = await repo.countNotifications(opportunityId);
    expect(notifCount).toBe(1);

    const scoreCount = await repo.countScoreResults(opportunityId);
    expect(scoreCount).toBe(1);
  });
});

describe('CORE-01: HOT synthetic event produces one alert', () => {
  it('hot-vi-001 produces exactly one Telegram alert', async () => {
    const event = createSyntheticEvent({ fixtureId: 'hot-vi-001' });
    const result = await processOpportunity(event, {
      repo,
      dedup,
      notifier,
      clock,
      metrics,
      workspaceId: DEFAULT_WORKSPACE_ID,
    });

    expect(result.outcome).toBe('CREATED_AND_ALERTED');
    expect(['HOT', 'CRITICAL']).toContain(result.score.band);
    expect(notifier.callCount).toBe(1);
  });

  it('hot-en-001 produces exactly one Telegram alert', async () => {
    const event = createSyntheticEvent({ fixtureId: 'hot-en-001' });
    const result = await processOpportunity(event, {
      repo,
      dedup,
      notifier,
      clock,
      metrics,
      workspaceId: DEFAULT_WORKSPACE_ID,
    });

    expect(result.outcome).toBe('CREATED_AND_ALERTED');
    expect(['HOT', 'CRITICAL']).toContain(result.score.band);
    expect(notifier.callCount).toBe(1);
  });
});

describe('CORE-06: job-seeker/self-promotion suppressed', () => {
  it('negative-vi-001 is suppressed and produces no alert', async () => {
    const event = createSyntheticEvent({ fixtureId: 'negative-vi-001' });
    const result = await processOpportunity(event, {
      repo,
      dedup,
      notifier,
      clock,
      metrics,
      workspaceId: DEFAULT_WORKSPACE_ID,
    });

    expect(result.score.suppressed).toBe(true);
    expect(result.outcome).not.toBe('CREATED_AND_ALERTED');
    expect(notifier.callCount).toBe(0);
  });
});

describe('CORE-07: markup attack is escaped', () => {
  it('markup-attack-001 produces escaped alert with no unsafe URL', async () => {
    const event = createSyntheticEvent({ fixtureId: 'markup-attack-001' });
    const result = await processOpportunity(event, {
      repo,
      dedup,
      notifier,
      clock,
      metrics,
      workspaceId: DEFAULT_WORKSPACE_ID,
    });

    // The markup attack text contains buyer intent ("can nguoi lam website") so it should alert.
    expect(result.outcome).toBe('CREATED_AND_ALERTED');
    expect(notifier.callCount).toBe(1);

    const rendered = notifier.calls[0]!.rendered;
    expect(rendered.text).not.toContain('<script>');
    expect(rendered.text).toContain('&lt;script&gt;');
    expect(rendered.text).toContain(`source <code>${SYNTHETIC_SOURCE_ID}</code>`);
    expect(rendered.text).toContain('published ');

    // No javascript: URL in any button
    const allButtons = rendered.replyMarkup.inline_keyboard.flat();
    expect(allButtons.some((button) => button.text === 'NO LINK')).toBe(true);
    for (const b of allButtons) {
      if ('url' in b) {
        expect(b.url).not.toContain('javascript:');
      }
    }
  });
});

describe('CORE-02: sequential replay idempotency', () => {
  it('100 sequential calls with same sourceEventId produce one observation', async () => {
    const sourceEventId = 'sequential-test-001';
    for (let i = 0; i < 100; i++) {
      const event = createSyntheticEvent({
        fixtureId: 'hot-vi-001',
        sourceEventId,
      });
      await processOpportunity(event, {
        repo,
        dedup,
        notifier,
        clock,
        metrics,
        workspaceId: DEFAULT_WORKSPACE_ID,
      });
    }

    const obsCount = await repo.countObservations(SYNTHETIC_SOURCE_ID, sourceEventId);
    expect(obsCount).toBe(1);
    expect(notifier.callCount).toBe(1);
  });

  it('replay with changed text keeps the original opportunity and creates no orphan', async () => {
    const sourceEventId = 'changed-payload-replay-001';
    const first = await processOpportunity(
      createSyntheticEvent({ fixtureId: 'hot-vi-001', sourceEventId }),
      {
        repo, dedup, notifier, clock, metrics, workspaceId: DEFAULT_WORKSPACE_ID,
      },
    );
    const second = await processOpportunity(
      createSyntheticEvent({
        fixtureId: 'hot-vi-001',
        sourceEventId,
        text: 'Looking for a freelancer to build a unique admin dashboard this week. DM me with a quote. changed-payload',
      }),
      {
        repo, dedup, notifier, clock, metrics, workspaceId: DEFAULT_WORKSPACE_ID,
      },
    );

    expect(second.outcome).toBe('DUPLICATE_OBSERVATION');
    expect(second.opportunityId).toBe(first.opportunityId);
    expect(notifier.callCount).toBe(1);

    const orphanCheck = await pool.query(
      `SELECT count(*)::int AS count
         FROM opportunities o
         LEFT JOIN observations ob ON ob.opportunity_id = o.id
        WHERE ob.id IS NULL`,
    );
    expect(orphanCheck.rows[0]!.count).toBe(0);
  });
});

describe('CORE-04: exact cross-source copies merge into one opportunity', () => {
  it('same text from two different source IDs creates one opportunity, two observations', async () => {
    // Use the same text but different sourceEventIds (simulating cross-source).
    // Both share the same fingerprintNear (same text), so they merge into one opportunity.
    const text = 'Cần người làm landing page, budget 5tr, ib mình. Unique cross-source test.';

    const event1 = createSyntheticEvent({
      sourceEventId: 'cross-source-a',
      text,
    });
    // Simulate a different source by using a different sourceEventId.
    // In Phase 0 both use SYNTHETIC_SOURCE_ID, so this tests same-source different-event merge.
    const event2 = createSyntheticEvent({
      sourceId: SECOND_SYNTHETIC_SOURCE_ID,
      sourceEventId: 'cross-source-b',
      text,
    });

    const r1 = await processOpportunity(event1, {
      repo, dedup, notifier, clock, metrics, workspaceId: DEFAULT_WORKSPACE_ID,
    });
    const r2 = await processOpportunity(event2, {
      repo, dedup, notifier, clock, metrics, workspaceId: DEFAULT_WORKSPACE_ID,
    });

    expect(r1.opportunityId).toBe(r2.opportunityId);
    expect(r1.outcome).toBe('CREATED_AND_ALERTED');
    // Second observation is new but no second alert (notification already exists for this opportunity).
    expect(r2.outcome).not.toBe('CREATED_AND_ALERTED');
    expect(notifier.callCount).toBe(1);

    const observations = await pool.query(
      'SELECT source_id FROM observations WHERE opportunity_id = $1 ORDER BY source_id',
      [r1.opportunityId],
    );
    expect(observations.rows.map((row) => row.source_id)).toEqual([
      SYNTHETIC_SOURCE_ID,
      SECOND_SYNTHETIC_SOURCE_ID,
    ]);
  });
});

describe('CORE-05: concurrent cross-source posts of the same job race safely', () => {
  it('same canonical job, different fingerprints, ingested concurrently → one opportunity, no dropped event', async () => {
    // Regression: both transactions previously missed the merge SELECT and the
    // loser died on idx_opportunities_dedup_key (23505), silently dropping the
    // event. The dedup-key advisory lock serializes them instead.
    for (let round = 0; round < 15; round++) {
      notifier.reset();
      const title = `Cần người làm landing page bán mỹ phẩm đợt ${round}, budget 5tr`;
      const mk = (sourceEventId: string, sourceId: string | undefined, tail: string) =>
        createSyntheticEvent({
          sourceEventId,
          ...(sourceId !== undefined ? { sourceId } : {}),
          title,
          text: `${tail}. ${title}. IB mình ngay.`,
          author: { username: `shop-my-pham-${round}` },
        });

      const [a, b] = await Promise.all([
        processOpportunity(mk(`race-a-${round}`, SYNTHETIC_SOURCE_ID, 'Gấp lắm'), {
          repo,
          dedup,
          notifier,
          clock,
          metrics,
          workspaceId: DEFAULT_WORKSPACE_ID,
        }),
        processOpportunity(mk(`race-b-${round}`, SECOND_SYNTHETIC_SOURCE_ID, 'Cần gấp'), {
          repo,
          dedup,
          notifier,
          clock,
          metrics,
          workspaceId: DEFAULT_WORKSPACE_ID,
        }),
      ]);

      // Both events survive and collapse to exactly one opportunity.
      expect(new Set([a.opportunityId, b.opportunityId]).size).toBe(1);
      // Exactly one alert for the canonical job.
      expect(notifier.callCount).toBe(1);

      const oppCount = await pool.query(
        `SELECT COUNT(*)::int AS c FROM opportunities WHERE id = $1`,
        [a.opportunityId],
      );
      expect(oppCount.rows[0]!.c).toBe(1);
    }
  });
});
