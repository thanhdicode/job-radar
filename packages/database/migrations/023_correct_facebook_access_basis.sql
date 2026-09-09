-- 023: record the real Facebook connector access method.
-- This connector uses a personal browser session, not an official Meta API.
UPDATE sources
SET access_basis = 'personal_account_browser_session_unofficial_automation',
    access_reviewed_at = now(),
    updated_at = now()
WHERE id = '00000000-0000-0000-0000-000000000030'
  AND connector_type = 'facebook_browser';
