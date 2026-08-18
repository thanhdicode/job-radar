import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createPool, OpportunityRepository, runMigrations } from '@job-radar/database';
import type { Pool } from 'pg';
import { processOpportunity } from '@job-radar/core';
import { ExactDedupEngine, SystemClock } from '@job-radar/core';
import { createMetricsRegistry, createHotPathMetrics, createLogger } from '@job-radar/observability';
import { FakeNotifier } from '../../src/modules/telegram/fake-notifier.js';
import type { RawOpportunityEvent } from '@job-radar/contracts';

const DATABASE_URL = process.env['DATABASE_URL'] ?? 'postgresql://jobradar:jobradar_dev@localhost:5432/jobradar';
const WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';

describe('RESTART-IDEMPOTENCY: events survive restart and are deduplicated', () => {
  let pool: Pool;

  beforeAll(async () => {
    await runMigrations(DATABASE_URL);
    pool = createPool({ connectionString: DATABASE_URL, min: 1, max: 5 });
  });

  afterAll(async () => {
    await pool.end();
  });

  it('processes the same event before and after a simulated restart without duplication', async () => {
    const repo = new OpportunityRepository(pool);
    const logger = createLogger({ level: 'silent', isProduction: false });
    const metricsRegistry = createMetricsRegistry();
    const metrics = createHotPathMetrics(metricsRegistry);

    const event: RawOpportunityEvent = {
      schemaVersion: 1,
      connectorType: 'telegram',
      sourceId: '00000000-0000-0000-0000-000000000034',
      sourceEventId: `restart-test-${Date.now()}`,
      connectorReceivedAt: new Date().toISOString(),
      content: {
        textOriginal: 'Can dev lam landing page restart idempotency test',
      },
      platform: {
        parserVersion: 'test-v1',
      },
    };

    // First processing (before "restart")
    const notifier1 = new FakeNotifier();
    const result1 = await processOpportunity(event, {
      repo,
      dedup: new ExactDedupEngine(),
      notifier: notifier1,
      clock: new SystemClock(),
      metrics,
      workspaceId: WORKSPACE_ID,
      alertMaxAgeSeconds: 900,
    });
    expect(['CREATED_AND_ALERTED', 'CREATED_NO_ALERT']).toContain(result1.outcome);
    const opportunityId = result1.opportunityId;

    // Simulate restart: create new deps (new dedup engine, new notifier)
    const notifier2 = new FakeNotifier();
    const result2 = await processOpportunity(event, {
      repo,
      dedup: new ExactDedupEngine(),
      notifier: notifier2,
      clock: new SystemClock(),
      metrics,
      workspaceId: WORKSPACE_ID,
      alertMaxAgeSeconds: 900,
    });

    // After restart, the event should be deduplicated by the database
    expect(result2.outcome).toBe('DUPLICATE_OBSERVATION');
    expect(result2.opportunityId).toBe(opportunityId);
    // No new notification should be sent
    expect(notifier2.calls).toHaveLength(0);
  });

  it('processes multiple different events after restart without interference', async () => {
    const repo = new OpportunityRepository(pool);
    const logger = createLogger({ level: 'silent', isProduction: false });
    const metricsRegistry = createMetricsRegistry();
    const metrics = createHotPathMetrics(metricsRegistry);

    const baseEvent: RawOpportunityEvent = {
      schemaVersion: 1,
      connectorType: 'telegram',
      sourceId: '00000000-0000-0000-0000-000000000034',
      sourceEventId: `restart-multi-${Date.now()}`,
      connectorReceivedAt: new Date().toISOString(),
      content: {
        textOriginal: 'Can dev lam website multi event restart test',
      },
      platform: {
        parserVersion: 'test-v1',
      },
    };

    // Process first event
    const notifier1 = new FakeNotifier();
    await processOpportunity(baseEvent, {
      repo,
      dedup: new ExactDedupEngine(),
      notifier: notifier1,
      clock: new SystemClock(),
      metrics,
      workspaceId: WORKSPACE_ID,
      alertMaxAgeSeconds: 900,
    });

    // After "restart", process a different event
    const newEvent: RawOpportunityEvent = {
      ...baseEvent,
      sourceEventId: `restart-multi-new-${Date.now()}`,
      content: { textOriginal: 'Can dev lam mobile app new event after restart' },
    };
    const notifier2 = new FakeNotifier();
    const result = await processOpportunity(newEvent, {
      repo,
      dedup: new ExactDedupEngine(),
      notifier: notifier2,
      clock: new SystemClock(),
      metrics,
      workspaceId: WORKSPACE_ID,
      alertMaxAgeSeconds: 900,
    });
    expect(['CREATED_AND_ALERTED', 'CREATED_NO_ALERT']).toContain(result.outcome);
  });
});
