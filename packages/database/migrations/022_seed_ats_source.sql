-- 022: seed ATS source row (Greenhouse/Lever/Ashby public boards).
-- The ATS mapper previously hardcoded a non-UUID sourceId ('ats'), which would
-- violate sources(id uuid) FK on every insert. This row is the fix target.

INSERT INTO sources (id, workspace_id, connector_type, name, enabled, status, access_basis, access_reviewed_at)
VALUES (
  '00000000-0000-0000-0000-000000000041',
  '00000000-0000-0000-0000-000000000001',
  'ats',
  'ATS Job Boards (Greenhouse / Lever / Ashby)',
  true,
  'RUNNING',
  'public_documented_api_no_credentials',
  now()
)
ON CONFLICT (id) DO NOTHING;
