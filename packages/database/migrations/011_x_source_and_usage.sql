-- 011: seed X source and persist local X usage-guard state.
-- X is consumed through the official API v2 Filtered Stream. Usage state is a
-- local conservative estimate used to stop accidental paid Post-read drain.

INSERT INTO sources (id, workspace_id, connector_type, name, enabled, status, access_basis, access_reviewed_at, terms_url)
VALUES (
  '00000000-0000-0000-0000-000000000033',
  '00000000-0000-0000-0000-000000000001',
  'x',
  'X Filtered Stream',
  false,
  'DISABLED',
  'official_x_api_v2_filtered_stream',
  now(),
  'https://docs.x.com/x-api'
)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS connector_usage_state (
  source_id uuid PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE,
  state_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
