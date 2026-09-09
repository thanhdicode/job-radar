-- 024: operator viewed state for dashboard triage.
-- Ingestion must never write this field; only an authenticated dashboard action does.
ALTER TABLE opportunities
  ADD COLUMN viewed_at timestamptz;

CREATE INDEX idx_opportunities_workspace_viewed_detected
  ON opportunities (workspace_id, viewed_at, first_detected_at DESC);
