/**
 * Scoring feedback service.
 *
 * Records user feedback on scored opportunities and computes per-category
 * weight deltas that can be applied to the fast-scoring weights to improve
 * precision over time.
 *
 * Adjustment logic:
 *  - Many NOT_RELEVANT on SERVICE_MATCH-heavy posts  → reduce SERVICE_MATCH weight
 *  - Many WON on BUYER_INTENT-heavy posts             → increase BUYER_INTENT weight
 *  - Weights are clamped to the [MIN_WEIGHT, MAX_WEIGHT] band.
 */
import type pg from 'pg';
import type { Logger, Registry } from '@job-radar/observability';
import { FeedbackAction } from '@job-radar/contracts';
import type { ScoringFeedback, FeedbackStats } from '@job-radar/contracts';
import { CATEGORY_WEIGHTS } from '@job-radar/core';
import type { FeedbackStore } from '@job-radar/core';
import { createFeedbackMetrics, type FeedbackMetrics } from './feedback-metrics.js';

/** Minimum allowed value for an adjusted category weight. */
export const MIN_WEIGHT = 5;

/** Maximum allowed value for an adjusted category weight. */
export const MAX_WEIGHT = 50;

/** Type of the fast-scoring category weights map. */
export type CategoryWeights = Record<string, number>;

/** Per-category weight delta, in weight points (not percentages). */
export type WeightAdjustments = Record<string, number>;

export interface FeedbackServiceDeps {
  store: FeedbackStore;
  logger: Logger;
  metricsRegistry: Registry;
}

/**
 * Default category weights copied from the fast-scoring keyword table.
 * Used as the baseline when computing adjusted weights.
 */
export const DEFAULT_WEIGHTS: CategoryWeights = { ...CATEGORY_WEIGHTS };

/**
 * Maps each feedback action to a sign that drives the weight adjustment:
 * positive outcomes push weights up, negative outcomes push them down.
 */
const ACTION_SIGN: Record<FeedbackAction, number> = {
  [FeedbackAction.NOT_RELEVANT]: -1,
  [FeedbackAction.CONTACTED]: 1,
  [FeedbackAction.WON]: 2,
  [FeedbackAction.LOST]: -1,
  [FeedbackAction.SAVED]: 1,
};

/**
 * Category that dominates a SERVICE_MATCH-heavy post. When many NOT_RELEVANT
 * feedbacks arrive for such posts, this weight is reduced.
 */
const SERVICE_MATCH_KEY = 'SERVICE_MATCH';

/**
 * Category that dominates a BUYER_INTENT-heavy post. When many WON feedbacks
 * arrive for such posts, this weight is increased.
 */
const BUYER_INTENT_KEY = 'BUYER_INTENT';

/**
 * Step size (in weight points) applied per net vote for a category.
 * Keeps adjustments gradual so a single feedback cannot swing weights wildly.
 */
const STEP_PER_VOTE = 1;

export class FeedbackService {
  private readonly store: FeedbackStore;
  private readonly logger: Logger;
  private readonly metrics: FeedbackMetrics;

  constructor(deps: FeedbackServiceDeps) {
    this.store = deps.store;
    this.logger = deps.logger;
    this.metrics = createFeedbackMetrics(deps.metricsRegistry);
  }

  /**
   * Record a piece of user feedback for a scored observation.
   *
   * Persists the feedback, emits a Prometheus counter increment, and returns
   * the stored record with server-assigned timestamp.
   */
  async recordFeedback(observationId: string, action: FeedbackAction, opportunityId = ''): Promise<ScoringFeedback> {
    const feedback: ScoringFeedback = {
      observationId,
      opportunityId,
      action,
      createdAt: new Date(),
    };
    await this.store.save(feedback);
    this.metrics.record(action);
    this.logger.debug({ observationId, action }, 'feedback recorded');
    return feedback;
  }

  /**
   * Compute per-category weight deltas based on accumulated feedback.
   *
   * The delta for each category is driven by the sign of the feedback actions:
   * reinforcing actions (WON/CONTACTED/SAVED) push the weight up, while
   * negative actions (NOT_RELEVANT/LOST) push it down. The magnitude scales
   * with the net vote count so that stronger consensus produces larger shifts.
   *
   * Specialisation per the feedback-loop contract:
   *  - NOT_RELEVANT votes penalise SERVICE_MATCH (posts dominated by service
   *    phrase matching but judged irrelevant are likely over-weighted there).
   *  - WON votes reinforce BUYER_INTENT (won opportunities that were heavy on
   *    buyer-intent signals validate that weight).
   *
   * All other categories move with the global net vote, so they drift gently
   * in the direction the overall feedback signals.
   */
  async getWeightAdjustments(): Promise<WeightAdjustments> {
    const stats = await this.store.getStats();
    const adjustments: WeightAdjustments = {};

    // Global net vote across all feedback: positive outcome → +, negative → -.
    // WON counts double because it is the strongest positive signal.
    let globalNet = 0;
    for (const action of Object.keys(ACTION_SIGN) as FeedbackAction[]) {
      globalNet += ACTION_SIGN[action] * stats.byAction[action];
    }

    const notRelevant = stats.byAction[FeedbackAction.NOT_RELEVANT];
    const won = stats.byAction[FeedbackAction.WON];

    for (const category of Object.keys(DEFAULT_WEIGHTS)) {
      let delta = globalNet * STEP_PER_VOTE;

      // Specialise the two categories named in the feedback-loop contract.
      if (category === SERVICE_MATCH_KEY) {
        delta += notRelevant * STEP_PER_VOTE * ACTION_SIGN[FeedbackAction.NOT_RELEVANT];
      } else if (category === BUYER_INTENT_KEY) {
        delta += won * STEP_PER_VOTE * ACTION_SIGN[FeedbackAction.WON];
      }

      adjustments[category] = delta;
    }

    this.logger.debug({ globalNet, notRelevant, won, adjustments }, 'computed weight adjustments');
    return adjustments;
  }

  /**
   * Returns the current weights with adjustments applied and clamped to
   * the [MIN_WEIGHT, MAX_WEIGHT] band.
   */
  async getAdjustedWeights(): Promise<CategoryWeights> {
    const adjustments = await this.getWeightAdjustments();
    const adjusted: CategoryWeights = {};
    for (const [category, base] of Object.entries(DEFAULT_WEIGHTS)) {
      const delta = adjustments[category] ?? 0;
      adjusted[category] = clamp(base + delta, MIN_WEIGHT, MAX_WEIGHT);
    }
    return adjusted;
  }

  /** Aggregate feedback statistics for dashboards / debugging. */
  async getStats(): Promise<FeedbackStats> {
    return this.store.getStats();
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Persist a scoring feedback record into the scoring_feedback table.
 *
 * Intended for use in code paths that write directly to Postgres rather than
 * going through the FeedbackStore abstraction (e.g. bulk imports).
 */
export async function saveFeedbackToDb(pool: pg.Pool, feedback: ScoringFeedback): Promise<void> {
  await pool.query(
    `INSERT INTO scoring_feedback (observation_id, opportunity_id, action, created_at)
     VALUES ($1, $2, $3, $4)`,
    [feedback.observationId, feedback.opportunityId, feedback.action, feedback.createdAt],
  );
}
