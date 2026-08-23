-- 020: seed jobspy source row for the JobSpy sidecar connector.
-- The sidecar (apps/jobspy-service) scrapes boards WITHOUT public APIs
-- (Indeed, Glassdoor, ZipRecruiter, Google, Bayt, Naukri).
-- DISABLED by default — the operator explicitly accepts platform ToS risk
-- and enables via JOBSPY_ENABLED=true. Personal use only.

INSERT INTO sources (id, workspace_id, connector_type, name, enabled, status, access_basis, access_reviewed_at)
VALUES (
  '00000000-0000-0000-0000-000000000040',
  '00000000-0000-0000-0000-000000000001',
  'jobspy',
  'JobSpy Aggregator (Indeed/Glassdoor/ZipRecruiter)',
  false,
  'DISABLED',
  'scraper_tos_risk_operator_accepted_off_by_default',
  now()
)
ON CONFLICT (id) DO NOTHING;
