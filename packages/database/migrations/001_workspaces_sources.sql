-- 001: workspaces, sources, source_credentials, connector_checkpoints

CREATE TABLE workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  timezone text NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  connector_type text NOT NULL,
  name text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'DISABLED',
  config_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  access_basis text NOT NULL,
  access_reviewed_at timestamptz,
  terms_url text,
  last_event_at timestamptz,
  last_success_at timestamptz,
  last_error_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_sources_workspace_enabled_type
  ON sources (workspace_id, enabled, connector_type);

CREATE TABLE source_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid UNIQUE NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  secret_ref text,
  encrypted_blob bytea,
  key_version text,
  scopes text[],
  expires_at timestamptz,
  last_rotated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE connector_checkpoints (
  source_id uuid PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE,
  checkpoint_version int NOT NULL DEFAULT 1,
  cursor text,
  high_water_timestamp timestamptz,
  state_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
