-- 010: seed Mastodon source row for the Phase 2 streaming connector.
-- The Mastodon connector consumes configured instance streaming endpoints via
-- the official Mastodon streaming API. All observations share this single
-- source_id so that cross-instance federated post deduplication works via the
-- (source_id, source_event_id) unique constraint on observations.

INSERT INTO sources (id, workspace_id, connector_type, name, enabled, status, access_basis, access_reviewed_at)
VALUES (
  '00000000-0000-0000-0000-000000000032',
  '00000000-0000-0000-0000-000000000001',
  'mastodon',
  'Mastodon Streaming',
  false,
  'DISABLED',
  'mastodon_official_streaming_api_per_instance_token',
  now()
)
ON CONFLICT (id) DO NOTHING;
