-- 016: seed facebook_browser source for the Python crawler webhook connector

INSERT INTO sources (id, workspace_id, connector_type, name, enabled, status, access_basis, access_reviewed_at)
VALUES (
  '00000000-0000-0000-0000-000000000030',
  '00000000-0000-0000-0000-000000000001',
  'facebook_browser',
  'Facebook Browser Crawler',
  true,
  'RUNNING',
  'official_api',
  now()
)
ON CONFLICT (id) DO NOTHING;
