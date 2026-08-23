/**
 * Scoring feedback contracts.
 *
 * User feedback on scored opportunities drives automatic weight adjustments
 * for the fast-scoring categories. Positive outcomes (WON, CONTACTED) reinforce
 * the categories that dominated the score; negative outcomes (NOT_RELEVANT)
 * penalise them.
 */

export enum FeedbackAction {
  NOT_RELEVANT = 'NOT_RELEVANT',
  CONTACTED = 'CONTACTED',
  WON = 'WON',
  LOST = 'LOST',
  SAVED = 'SAVED',
}

export const FEEDBACK_ACTIONS: readonly FeedbackAction[] = [
  FeedbackAction.NOT_RELEVANT,
  FeedbackAction.CONTACTED,
  FeedbackAction.WON,
  FeedbackAction.LOST,
  FeedbackAction.SAVED,
] as const;

export interface ScoringFeedback {
  observationId: string;
  opportunityId: string;
  action: FeedbackAction;
  createdAt: Date;
}

/**
 * Aggregate statistics derived from stored feedback, used to compute
 * per-category weight deltas.
 */
export interface FeedbackStats {
  totalFeedbacks: number;
  byAction: Record<FeedbackAction, number>;
  /** Ratio of positive outcomes (WON) to total terminal outcomes (WON + LOST). */
  conversionRate: number;
}
