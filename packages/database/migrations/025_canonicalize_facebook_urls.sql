-- 025: strip expiring tracking parameters from stored Facebook permalinks.
UPDATE observations
SET canonical_url = regexp_replace(canonical_url, '[?#].*$', ''),
    updated_at = now()
WHERE connector_type = 'facebook_browser'
  AND canonical_url IS NOT NULL;
