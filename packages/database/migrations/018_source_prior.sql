-- Migration: source_prior
-- Tracks historical conversion rate per source for source-prior scoring

CREATE TABLE IF NOT EXISTS source_prior (
  source_id TEXT PRIMARY KEY,
  total_observations INTEGER NOT NULL DEFAULT 0,
  total_converted INTEGER NOT NULL DEFAULT 0,
  conversion_rate DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_source_prior_conversion ON source_prior (conversion_rate DESC);
