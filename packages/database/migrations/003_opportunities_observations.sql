-- 003: opportunities, observations

CREATE TABLE opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'NEW',
  current_fast_score smallint,
  current_band text,
  title text,
  canonical_text text NOT NULL,
  fingerprint_near text NOT NULL,
  first_published_at timestamptz,
  first_detected_at timestamptz NOT NULL DEFAULT now(),
  last_observed_at timestamptz NOT NULL DEFAULT now(),
  alerted_at timestamptz,
  saved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, fingerprint_near)
);

CREATE INDEX idx_opportunities_workspace_detected
  ON opportunities (workspace_id, first_detected_at DESC);
CREATE INDEX idx_opportunities_workspace_band_detected
  ON opportunities (workspace_id, current_band, first_detected_at DESC);
CREATE INDEX idx_opportunities_workspace_status_detected
  ON opportunities (workspace_id, status, first_detected_at DESC);

CREATE TABLE observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  source_id uuid NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  connector_type text NOT NULL,
  source_event_id text NOT NULL,
  source_published_at timestamptz,
  connector_received_at timestamptz NOT NULL,
  text_original text NOT NULL,
  text_normalized text NOT NULL,
  text_search text NOT NULL,
  canonical_url text,
  open_action_json jsonb,
  author_json jsonb,
  community_json jsonb,
  fingerprint_exact text NOT NULL,
  fingerprint_near text NOT NULL,
  raw_payload_redacted jsonb,
  raw_retention_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_id, source_event_id)
);

CREATE INDEX idx_observations_opportunity ON observations (opportunity_id);
CREATE INDEX idx_observations_source_received
  ON observations (source_id, connector_received_at DESC);
CREATE INDEX idx_observations_fingerprint_exact ON observations (fingerprint_exact);
CREATE INDEX idx_observations_fingerprint_near ON observations (fingerprint_near);
