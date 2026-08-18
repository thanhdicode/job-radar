-- 012: seed Telegram community source row for the Phase 4 source connector.
-- The Telegram source connector monitors allowed chats via the official Bot API
-- webhook. The configured bot only receives updates from chats where it is a
-- member/admin (groups/supergroups) or subscriber (channels). All observations
-- share this single source_id so that (source_id, source_event_id) idempotency
-- works across replayed webhook updates.

INSERT INTO sources (id, workspace_id, connector_type, name, enabled, status, access_basis, access_reviewed_at, terms_url)
VALUES (
  '00000000-0000-0000-0000-000000000034',
  '00000000-0000-0000-0000-000000000001',
  'telegram',
  'Telegram Community Source',
  false,
  'DISABLED',
  'telegram_official_bot_api_webhook_allowed_chats_only',
  now(),
  'https://core.telegram.org/bots/api'
)
ON CONFLICT (id) DO NOTHING;
