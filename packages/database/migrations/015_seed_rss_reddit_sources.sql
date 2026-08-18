-- 015: seed RSS/Atom source row for the secondary connector.
-- The RSS connector polls configured feeds using ETag/If-Modified-Since
-- for efficient conditional GET. Only approved public feeds with documented
-- access basis are monitored.

INSERT INTO sources (id, workspace_id, connector_type, name, enabled, status, access_basis, access_reviewed_at, terms_url)
VALUES (
  '00000000-0000-0000-0000-000000000037',
  '00000000-0000-0000-0000-000000000001',
  'rss',
  'RSS/Atom Feed Source',
  false,
  'DISABLED',
  'rss_atom_public_feed_conditional_get',
  now(),
  'https://www.rssboard.org/rss-specification'
)
ON CONFLICT (id) DO NOTHING;

-- Seed Reddit source row (disabled until official API access is configured).
INSERT INTO sources (id, workspace_id, connector_type, name, enabled, status, access_basis, access_reviewed_at, terms_url)
VALUES (
  '00000000-0000-0000-0000-000000000038',
  '00000000-0000-0000-0000-000000000001',
  'reddit',
  'Reddit API Source',
  false,
  'DISABLED',
  'reddit_official_api_pending_access_review',
  now(),
  'https://www.reddit.com/dev/api'
)
ON CONFLICT (id) DO NOTHING;
