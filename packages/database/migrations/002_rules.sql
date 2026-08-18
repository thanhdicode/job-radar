-- 002: keyword_packs, keyword_terms, source_priors

CREATE TABLE keyword_packs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  language text NOT NULL,
  version text NOT NULL,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','ACTIVE','ARCHIVED')),
  alert_threshold int NOT NULL DEFAULT 75,
  scoring_mode text NOT NULL DEFAULT 'FREELANCE_PLUS_CONTRACT',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name, version)
);

CREATE TABLE keyword_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pack_id uuid NOT NULL REFERENCES keyword_packs(id) ON DELETE CASCADE,
  category text NOT NULL,
  original_term text NOT NULL,
  normalized_term text NOT NULL,
  match_mode text NOT NULL DEFAULT 'TOKEN' CHECK (match_mode IN ('EXACT','PHRASE','TOKEN','REGEX')),
  polarity text NOT NULL DEFAULT 'POSITIVE' CHECK (polarity IN ('POSITIVE','NEGATIVE','HARD_NEGATIVE')),
  weight_override numeric,
  enabled boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_keyword_terms_pack ON keyword_terms (pack_id, enabled);

CREATE TABLE source_priors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_community_key text NOT NULL,
  sample_count int NOT NULL DEFAULT 0,
  relevant_count int NOT NULL DEFAULT 0,
  contacted_count int NOT NULL DEFAULT 0,
  won_count int NOT NULL DEFAULT 0,
  smoothed_prior numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, source_community_key)
);
