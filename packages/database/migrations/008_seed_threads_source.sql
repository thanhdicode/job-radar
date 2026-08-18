-- 008: seed Threads source row for the Phase 1 connector.
-- The Threads connector reads from the official Meta Threads keyword search API.
-- All observations from this connector share this single source_id so that
-- cross-query deduplication works via the (source_id, source_event_id) unique
-- constraint on observations.

INSERT INTO sources (id, workspace_id, connector_type, name, enabled, status, access_basis, access_reviewed_at)
VALUES (
  '00000000-0000-0000-0000-000000000030',
  '00000000-0000-0000-0000-000000000001',
  'threads',
  'Threads Keyword Search',
  false,
  'DISABLED',
  'official_api_threads_keyword_search',
  now()
)
ON CONFLICT (id) DO NOTHING;
