import { describe, it, expect } from 'vitest';
import { InMemoryFeedbackStore } from './feedback-store.js';
import { FeedbackAction } from '@job-radar/contracts';
import type { ScoringFeedback } from '@job-radar/contracts';

function fb(action: FeedbackAction): ScoringFeedback {
  return { observationId: `obs-${action}`, opportunityId: 'opp-1', action, createdAt: new Date() };
}

describe('InMemoryFeedbackStore', () => {
  it('returns empty stats with zero conversion rate when empty', async () => {
    const store = new InMemoryFeedbackStore();
    const stats = await store.getStats();
    expect(stats.totalFeedbacks).toBe(0);
    expect(stats.conversionRate).toBe(0);
    expect(stats.byAction[FeedbackAction.WON]).toBe(0);
  });

  it('computes byAction counts and conversion rate', async () => {
    const store = new InMemoryFeedbackStore();
    await store.save(fb(FeedbackAction.WON));
    await store.save(fb(FeedbackAction.LOST));
    await store.save(fb(FeedbackAction.NOT_RELEVANT));
    const stats = await store.getStats();
    expect(stats.totalFeedbacks).toBe(3);
    expect(stats.byAction[FeedbackAction.WON]).toBe(1);
    expect(stats.byAction[FeedbackAction.LOST]).toBe(1);
    expect(stats.byAction[FeedbackAction.NOT_RELEVANT]).toBe(1);
    // conversionRate = WON / (WON + LOST) = 1/2
    expect(stats.conversionRate).toBeCloseTo(0.5);
  });

  it('getAll returns stored feedback', async () => {
    const store = new InMemoryFeedbackStore();
    await store.save(fb(FeedbackAction.CONTACTED));
    const all = await store.getAll();
    expect(all).toHaveLength(1);
    expect(all[0]?.action).toBe(FeedbackAction.CONTACTED);
  });
});
