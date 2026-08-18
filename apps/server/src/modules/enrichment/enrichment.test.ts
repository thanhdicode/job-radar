import { describe, it, expect, beforeEach } from 'vitest';
import { FakeProvider, DisabledProvider } from './enrichment-providers.js';
import { CostGuard } from './cost-guard.js';
import { enrichmentResultSchema } from './enrichment-schemas.js';
import { createLogger } from '@job-radar/observability';

describe('enrichment-providers', () => {

  describe('DisabledProvider', () => {
    it('returns a no-op result without calling any LLM', async () => {
      const provider = new DisabledProvider();
      const result = await provider.enrich({
        opportunityId: '00000000-0000-0000-0000-000000000001',
        observationId: '00000000-0000-0000-0000-000000000002',
        text: 'Can dev lam landing page',
        sourceConnectorType: 'telegram',
      });
      expect(result.buyerIntentConfidence).toBe(0);
      expect(result.servicesNeeded).toEqual([]);
      expect(result.urgency).toBe('unknown');
    });
  });

  describe('FakeProvider', () => {
    it('extracts services from text deterministically', async () => {
      const provider = new FakeProvider();
      const result = await provider.enrich({
        opportunityId: '00000000-0000-0000-0000-000000000001',
        observationId: '00000000-0000-0000-0000-000000000002',
        text: 'Can dev lam landing page gap trong 2 ngay inbox em',
        sourceConnectorType: 'telegram',
      });
      expect(result.servicesNeeded).toContain('web development');
      expect(result.urgency).toBe('high');
      expect(result.contactMethods).toContain('direct message');
      expect(result.buyerIntentConfidence).toBeGreaterThan(0.5);
    });

    it('detects spam probability for promotional content', async () => {
      const provider = new FakeProvider();
      const result = await provider.enrich({
        opportunityId: '00000000-0000-0000-0000-000000000001',
        observationId: '00000000-0000-0000-0000-000000000002',
        text: 'buy now click here special offer',
        sourceConnectorType: 'telegram',
      });
      expect(result.spamProbability).toBeGreaterThan(0.5);
    });

    it('returns valid result that passes Zod schema', async () => {
      const provider = new FakeProvider();
      const result = await provider.enrich({
        opportunityId: '00000000-0000-0000-0000-000000000001',
        observationId: '00000000-0000-0000-0000-000000000002',
        text: 'Looking for a developer to build a mobile app',
        sourceConnectorType: 'telegram',
      });
      const validated = enrichmentResultSchema.safeParse(result);
      expect(validated.success).toBe(true);
    });
  });
});

describe('CostGuard', () => {
  let guard: CostGuard;
  const logger = createLogger({ level: 'silent', isProduction: false });

  beforeEach(() => {
    guard = new CostGuard(
      {
        dailyCostCapUsd: 1.0,
        monthlyCostCapUsd: 30.0,
        maxRequestsPerDay: 5,
      },
      logger,
    );
  });

  it('allows enrichment when under all caps', () => {
    expect(guard.canEnrich()).toBe(true);
  });

  it('blocks enrichment after daily request cap', () => {
    for (let i = 0; i < 5; i++) {
      guard.recordUsage(100, 0.01);
    }
    expect(guard.canEnrich()).toBe(false);
    expect(guard.isCapped()).toBe(true);
    expect(guard.getState().capReason).toBe('DAILY_REQUEST_CAP_EXCEEDED');
  });

  it('blocks enrichment after daily cost cap', () => {
    guard.recordUsage(100000, 1.5); // exceeds $1 cap
    expect(guard.canEnrich()).toBe(false);
    expect(guard.getState().capReason).toBe('DAILY_COST_CAP_EXCEEDED');
  });

  it('tracks monthly cost accumulation', () => {
    guard.recordUsage(1000, 0.5);
    guard.recordUsage(1000, 0.3);
    const state = guard.getState();
    expect(state.estimatedCostUsd).toBeCloseTo(0.8, 2);
    expect(state.monthlyCostUsd).toBeCloseTo(0.8, 2);
  });

  it('getState returns a copy', () => {
    const state1 = guard.getState();
    guard.recordUsage(100, 0.1);
    const state2 = guard.getState();
    expect(state1.requestCount).toBe(0);
    expect(state2.requestCount).toBe(1);
  });
});
