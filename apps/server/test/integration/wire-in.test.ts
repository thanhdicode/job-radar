import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import {
  createPool,
  OpportunityRepository,
  runMigrations,
} from '@job-radar/database';
import {
  ExactDedupEngine,
  SystemClock,
  processOpportunity,
} from '@job-radar/core';
import { FeedbackAction } from '@job-radar/contracts';
import { createLogger, createMetricsRegistry, createHotPathMetrics } from '@job-radar/observability';
import { FakeNotifier } from '../../src/modules/telegram/fake-notifier.js';
import { createSyntheticEvent } from '../../src/modules/connectors/synthetic.js';
import { PostgresFeedbackStore } from '../../src/modules/feedback/postgres-feedback-store.js';
import { FeedbackService } from '../../src/modules/feedback/feedback-service.js';
import { ensureEnrichmentTable } from '../../src/modules/enrichment/enrichment-service.js';
import { pickEnrichmentCandidates } from '../../src/modules/enrichment/enrichment-worker.js';
import type { EnrichmentProvider } from '../../src/modules/enrichment/enrichment-providers.js';
import { EnrichmentService } from '../../src/modules/enrichment/enrichment-service.js';
import { CostGuard } from '../../src/modules/enrichment/cost-guard.js';

const { Pool } = pg;
const DEFAULT_WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://jobradar:jobradar_dev@localhost:5432/jobradar';

let pool: pg.Pool;
let repo: OpportunityRepository;
let notifier: FakeNotifier;
const clock = new SystemClock();
const registry = createMetricsRegistry();
const metrics = createHotPathMetrics(registry);
const dedup = new ExactDedupEngine();
const logger = createLogger({ level: 'silent' });

beforeAll(async () => {
  await runMigrations(DATABASE_URL);
  pool = new Pool({ connectionString: DATABASE_URL, application_name: 'job-radar-test' });
  repo = new OpportunityRepository(pool);
  await ensureEnrichmentTable(pool);
});

afterAll(async () => {
  if (pool) await pool.end();
});

beforeEach(async () => {
  notifier = new FakeNotifier();
  await pool.query('DELETE FROM enrichment_results');
  await pool.query('DELETE FROM scoring_feedback');
  await pool.query('DELETE FROM notifications');
  await pool.query('DELETE FROM score_results');
  await pool.query('DELETE FROM feedback');
  await pool.query('DELETE FROM opportunity_status_events');
  await pool.query('DELETE FROM observations');
  await pool.query('DELETE FROM opportunities');
});

async function ingestHotLead(): Promise<{ observationId: string; opportunityId: string }> {
  const sourceEventId = `wire-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  const event = createSyntheticEvent({
    fixtureId: 'hot-vi-001',
    sourceEventId,
    canonicalUrl: `https://example.com/lead-${Math.random()}`,
  });
  const result = await processOpportunity(event, {
    repo,
    dedup,
    notifier,
    clock,
    metrics,
    workspaceId: DEFAULT_WORKSPACE_ID,
  });
  expect(result.outcome).toBe('CREATED_AND_ALERTED');
  const obsRes = await pool.query(
    'SELECT id, opportunity_id FROM observations WHERE source_event_id = $1',
    [sourceEventId],
  );
  return {
    observationId: obsRes.rows[0]!.id as string,
    opportunityId: obsRes.rows[0]!.opportunity_id as string,
  };
}

describe('wired feedback loop (Postgres-backed)', () => {
  it('persists feedback across store instances and computes clamped weight adjustments', async () => {
    const { observationId } = await ingestHotLead();

    const firstStore = new PostgresFeedbackStore(pool);
    await firstStore.save({ observationId, opportunityId: '', action: FeedbackAction.NOT_RELEVANT, createdAt: new Date() });

    // A brand-new instance must see the persisted row (restart survival).
    const secondStore = new PostgresFeedbackStore(pool);
    const stats = await secondStore.getStats();
    expect(stats.totalFeedbacks).toBe(1);
    expect(stats.byAction[FeedbackAction.NOT_RELEVANT]).toBe(1);

    // Empty opportunityId is resolved from the observations table.
    const service = new FeedbackService({ store: secondStore, logger, metricsRegistry: registry });
    const adjusted = await service.getAdjustedWeights();
    // NOT_RELEVANT pushes global net negative → SERVICE_MATCH drops below its
    // static 25 but stays within the [5, 50] clamp band.
    expect(adjusted.SERVICE_MATCH).toBeLessThan(25);
    expect(adjusted.SERVICE_MATCH).toBeGreaterThanOrEqual(5);
  });
});

describe('wired enrichment candidates', () => {
  it('picks up a freshly alerted HOT lead and skips already-enriched ones', async () => {
    const provider: EnrichmentProvider = {
      name: 'fake-test',
      enrich: async () => ({
        buyerIntentConfidence: 0.92,
        projectType: 'landing page',
        servicesNeeded: ['web'],
        technologies: ['react'],
        urgency: 'high',
        spamProbability: 0.05,
        leadSummary: 'Mỹ phẩm cần landing page gấp',
        tokensUsed: 128,
      }),
    };
    const costGuard = new CostGuard(
      { dailyCostCapUsd: 5, monthlyCostCapUsd: 50, maxRequestsPerDay: 100 },
      logger,
    );
    const service = new EnrichmentService({
      pool,
      logger,
      provider,
      costGuard,
      notifier,
      workspaceId: DEFAULT_WORKSPACE_ID,
      enabled: true,
      minBand: 'HOT',
    });

    await ingestHotLead();

    const candidates = await pickEnrichmentCandidates(pool, DEFAULT_WORKSPACE_ID, 'HOT');
    expect(candidates.length).toBe(1);
    expect(candidates[0]!.sourceConnectorType).toBe('synthetic');

    const jobResult = await service.enrich(candidates[0]!);
    expect(jobResult.success).toBe(true);
    expect(jobResult.telegramEdited).toBe(true);

    // The alert message edit reached the fake notifier with the summary text.
    expect(notifier.messageEdits.length).toBe(1);
    expect(notifier.messageEdits[0]!.text).toContain('landing page');

    // Already enriched → no longer a candidate.
    const after = await pickEnrichmentCandidates(pool, DEFAULT_WORKSPACE_ID, 'HOT');
    expect(after.length).toBe(0);
  });
});
