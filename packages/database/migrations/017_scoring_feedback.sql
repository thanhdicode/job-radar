-- 017: scoring_feedback — user feedback on scored observations for the
-- scoring feedback loop. Each row records a single action (NOT_RELEVANT,
-- CONTACTED, WON, LOST, SAVED) taken against a scored observation, which the
-- FeedbackService aggregates to adjust fast-scoring category weights.

CREATE TABLE scoring_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  observation_id uuid NOT NULL REFERENCES observations(id) ON DELETE CASCADE,
  opportunity_id uuid NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('NOT_RELEVANT', 'CONTACTED', 'WON', 'LOST', 'SAVED')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_scoring_feedback_observation ON scoring_feedback (observation_id, created_at DESC);
CREATE INDEX idx_scoring_feedback_opportunity ON scoring_feedback (opportunity_id, created_at DESC);
CREATE INDEX idx_scoring_feedback_action ON scoring_feedback (action, created_at DESC);
