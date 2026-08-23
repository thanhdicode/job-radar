-- 019: seed jobboard source row for the public job board APIs connector
-- (Remotive, RemoteOK, HackerNews via Algolia). All three providers expose
-- documented, key-free public APIs; no credentials and no private endpoints.
-- Enabled by default: this connector is the zero-credential real-time path.

INSERT INTO sources (id, workspace_id, connector_type, name, enabled, status, access_basis, access_reviewed_at)
VALUES (
  '00000000-0000-0000-0000-000000000039',
  '00000000-0000-0000-0000-000000000001',
  'jobboard',
  'Public Job Boards (Remotive / RemoteOK / HackerNews)',
  true,
  'RUNNING',
  'public_documented_api_no_credentials',
  now()
)
ON CONFLICT (id) DO NOTHING;
