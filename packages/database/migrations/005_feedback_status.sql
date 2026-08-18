-- 005: feedback, opportunity_status_events, outcomes

CREATE TABLE feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  user_id uuid,
  kind text NOT NULL CHECK (kind IN ('RELEVANT','NOT_RELEVANT','SPAM','WRONG_INTENT','WRONG_SERVICE','GOOD_LEAD')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_feedback_opportunity ON feedback (opportunity_id, created_at DESC);

CREATE TABLE opportunity_status_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  actor text,
  source text NOT NULL CHECK (source IN ('TELEGRAM','DASHBOARD','SYSTEM')),
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_status_events_opportunity ON opportunity_status_events (opportunity_id, occurred_at DESC);

CREATE TABLE outcomes (
  opportunity_id uuid PRIMARY KEY REFERENCES opportunities(id) ON DELETE CASCADE,
  contacted_at timestamptz,
  client_replied_at timestamptz,
  won_at timestamptz,
  lost_at timestamptz,
  revenue_amount numeric,
  revenue_currency text,
  notes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
