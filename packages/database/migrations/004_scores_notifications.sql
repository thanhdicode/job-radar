-- 004: score_results, notifications

CREATE TABLE score_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  observation_id uuid REFERENCES observations(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('FAST','ENRICHED')),
  scoring_version text NOT NULL,
  relevance_score int NOT NULL,
  freshness_score int NOT NULL,
  total_score int NOT NULL,
  band text NOT NULL,
  suppressed boolean NOT NULL DEFAULT false,
  detail_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_score_results_opportunity ON score_results (opportunity_id, created_at DESC);

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('telegram')),
  generation int NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SENDING','SENT','FAILED','EXPIRED')),
  external_chat_id text,
  external_message_id text,
  attempt_count int NOT NULL DEFAULT 0,
  last_error_code text,
  last_error_message text,
  telegram_request_started_at timestamptz,
  telegram_accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (opportunity_id, channel, generation)
);

CREATE INDEX idx_notifications_status ON notifications (status, created_at);
