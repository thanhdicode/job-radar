-- 009: seed Bluesky source row for the Phase 2 Jetstream connector.
-- The Bluesky connector consumes the public Bluesky Jetstream firehose filtered
-- to app.bsky.feed.post commits. All observations from this connector share this
-- single source_id so that deduplication works via the (source_id, source_event_id)
-- unique constraint on observations.

INSERT INTO sources (id, workspace_id, connector_type, name, enabled, status, access_basis, access_reviewed_at)
VALUES (
  '00000000-0000-0000-0000-000000000031',
  '00000000-0000-0000-0000-000000000001',
  'bluesky',
  'Bluesky Jetstream',
  false,
  'DISABLED',
  'public_bluesky_jetstream_app_bsky_feed_post',
  now()
)
ON CONFLICT (id) DO NOTHING;
