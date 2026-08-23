-- 021: cross-source dedup — canonical key + multi-source references.
-- dedup_key: sha256(company|title) normalized (diacritics folded, noise stripped).
-- Two postings of the SAME job on different boards share one opportunity row;
-- observations from other boards attach to it and source_refs records every
-- board where the job was seen. Merge window bounds how far apart the posts
-- may appear (default 30 days, operator-configurable).

ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS dedup_key text;

ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS source_refs jsonb NOT NULL DEFAULT '[]'::jsonb;

-- One live opportunity per canonical job per workspace.
CREATE UNIQUE INDEX IF NOT EXISTS idx_opportunities_dedup_key
  ON opportunities (workspace_id, dedup_key)
  WHERE dedup_key IS NOT NULL;

-- Fast "recently observed" lookups used by the merge window check.
CREATE INDEX IF NOT EXISTS idx_opportunities_workspace_observed
  ON opportunities (workspace_id, last_observed_at DESC);
