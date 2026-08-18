-- 007: seed Phase 0 workspace, synthetic source, and default keyword pack

INSERT INTO workspaces (id, name, timezone)
VALUES ('00000000-0000-0000-0000-000000000001', 'default', 'Asia/Ho_Chi_Minh')
ON CONFLICT (id) DO NOTHING;

INSERT INTO sources (id, workspace_id, connector_type, name, enabled, status, access_basis, access_reviewed_at)
VALUES (
  '00000000-0000-0000-0000-000000000010',
  '00000000-0000-0000-0000-000000000001',
  'synthetic',
  'Synthetic Dev Connector',
  true,
  'RUNNING',
  'official_api',
  now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO keyword_packs (id, workspace_id, name, language, version, status, alert_threshold, scoring_mode)
VALUES (
  '00000000-0000-0000-0000-000000000020',
  '00000000-0000-0000-0000-000000000001',
  'seed-vi-en',
  'vi+en',
  'fast-v1.0.0',
  'ACTIVE',
  75,
  'FREELANCE_PLUS_CONTRACT'
)
ON CONFLICT (id) DO NOTHING;
