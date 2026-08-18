-- 013: seed Discord community source row for the Phase 4 source connector.
-- The Discord source connector uses the official Discord Gateway WebSocket with
-- a bot installed in allowed guilds. MESSAGE_CONTENT privileged intent is
-- required for full content; absence is surfaced via CONFIG_REQUIRED health.
-- All observations share this single source_id so that
-- (source_id, source_event_id) idempotency works across resume/reconnect.

INSERT INTO sources (id, workspace_id, connector_type, name, enabled, status, access_basis, access_reviewed_at, terms_url)
VALUES (
  '00000000-0000-0000-0000-000000000035',
  '00000000-0000-0000-0000-000000000001',
  'discord',
  'Discord Gateway Community Source',
  false,
  'DISABLED',
  'discord_official_gateway_bot_allowed_guilds_channels_only',
  now(),
  'https://discord.com/developers/docs/topics/gateway'
)
ON CONFLICT (id) DO NOTHING;
