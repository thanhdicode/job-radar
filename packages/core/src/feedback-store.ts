/**
 * Feedback store abstraction for the scoring feedback loop.
 *
 * Persists user feedback on scored opportunities and aggregates it into
 * statistics that the FeedbackService uses to compute per-category weight
 * deltas.
 */
import { FeedbackAction } from '@job-radar/contracts';
import type { ScoringFeedback, FeedbackStats } from '@job-radar/contracts';

export interface FeedbackStore {
  save(feedback: ScoringFeedback): Promise<void>;
  getAll(): Promise<ScoringFeedback[]>;
  getStats(): Promise<FeedbackStats>;
}

export type { FeedbackStats };

function emptyByAction(): Record<FeedbackAction, number> {
  return {
    [FeedbackAction.NOT_RELEVANT]: 0,
    [FeedbackAction.CONTACTED]: 0,
    [FeedbackAction.WON]: 0,
    [FeedbackAction.LOST]: 0,
    [FeedbackAction.SAVED]: 0,
  };
}

/**
 * In-memory feedback store for development and tests.
 *
 * Not persistent across restarts — production deployments should provide
 * a Postgres-backed implementation that writes to the scoring_feedback table.
 */
export class InMemoryFeedbackStore implements FeedbackStore {
  private readonly items: ScoringFeedback[] = [];

  async save(feedback: ScoringFeedback): Promise<void> {
    this.items.push(feedback);
  }

  async getAll(): Promise<ScoringFeedback[]> {
    return [...this.items];
  }

  async getStats(): Promise<FeedbackStats> {
    const byAction = emptyByAction();
    for (const item of this.items) {
      byAction[item.action] += 1;
    }
    const totalFeedbacks = this.items.length;
    const won = byAction[FeedbackAction.WON] ?? 0;
    const lost = byAction[FeedbackAction.LOST] ?? 0;
    const terminalOutcomes = won + lost;
    const conversionRate = terminalOutcomes > 0 ? won / terminalOutcomes : 0;
    return { totalFeedbacks, byAction, conversionRate };
  }

  /** Test helper — returns a snapshot of stored feedback items. */
  snapshot(): readonly ScoringFeedback[] {
    return this.items;
  }

  /** Test helper — clears all stored feedback. */
  clear(): void {
    this.items.length = 0;
  }
}
