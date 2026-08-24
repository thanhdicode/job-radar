import { FeedbackAction } from '@job-radar/contracts';
import type { ScoringFeedback, FeedbackStats } from '@job-radar/contracts';
import type { FeedbackStore } from '@job-radar/core';
import type { Pool } from 'pg';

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
 * Postgres-backed feedback store over the scoring_feedback table
 * (migration 017). Survives restarts, unlike the in-memory dev store.
 */
export class PostgresFeedbackStore implements FeedbackStore {
  constructor(private readonly pool: Pool) {}

  async save(feedback: ScoringFeedback): Promise<void> {
    let opportunityId = feedback.opportunityId;
    if (!opportunityId) {
      // Route callers may only know the observation — resolve its opportunity.
      const res = await this.pool.query(
        `SELECT opportunity_id FROM observations WHERE id = $1`,
        [feedback.observationId],
      );
      const found: unknown = res.rows[0]?.opportunity_id;
      if (typeof found !== 'string') {
        throw new Error(`observation ${feedback.observationId} not found`);
      }
      opportunityId = found;
    }
    await this.pool.query(
      `INSERT INTO scoring_feedback (observation_id, opportunity_id, action, created_at)
       VALUES ($1, $2, $3, $4)`,
      [feedback.observationId, opportunityId, feedback.action, feedback.createdAt],
    );
  }

  async getAll(): Promise<ScoringFeedback[]> {
    const res = await this.pool.query(
      `SELECT observation_id, opportunity_id, action, created_at
         FROM scoring_feedback ORDER BY created_at ASC`,
    );
    return res.rows.map((r) => ({
      observationId: r.observation_id as string,
      opportunityId: r.opportunity_id as string,
      action: r.action as FeedbackAction,
      createdAt: new Date(r.created_at as string),
    }));
  }

  async getStats(): Promise<FeedbackStats> {
    const res = await this.pool.query(
      `SELECT action, COUNT(*)::int AS count FROM scoring_feedback GROUP BY action`,
    );
    const byAction = emptyByAction();
    let totalFeedbacks = 0;
    for (const row of res.rows) {
      const action = row.action as FeedbackAction;
      const count = row.count as number;
      if (action in byAction) {
        byAction[action] += count;
        totalFeedbacks += count;
      }
    }
    const won = byAction[FeedbackAction.WON];
    const lost = byAction[FeedbackAction.LOST];
    const terminalOutcomes = won + lost;
    const conversionRate = terminalOutcomes > 0 ? won / terminalOutcomes : 0;
    return { totalFeedbacks, byAction, conversionRate };
  }
}
