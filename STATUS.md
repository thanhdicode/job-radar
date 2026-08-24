# OpenJob — Current Status

> Living document. Replaces the pre-commit "AUTONOMOUS_COMPLETION_STATUS"
> note, which described intent rather than reality. Last updated: 2026-08-24.

## What works today (verified by test suites)

- **Hot path end-to-end**: connector → normalize → FastScore → dedup →
  Postgres transaction → Telegram dispatch. 76 integration tests exercise
  this against real Postgres, including 100-way concurrency idempotency and
  a cross-source merge race regression.
- **15 connector types** across social firehose, community chat, job boards,
  ATS boards, RSS; optional Facebook crawler / JobSpy / Android bridge.
- **Deterministic scoring** with hard-negative suppression of job-seeker and
  self-promo posts; feedback loop adjusts category weights from persisted
  user feedback (Postgres-backed).
- **Async enrichment** (opt-in): BullMQ worker on Valkey edits alerts with AI
  analysis after delivery; cost-guarded; hot path never depends on it.
- **Dashboard**: read-only control plane with SSE live feed, new-lead banner,
  band/search/sort filtering — covered by 7 Playwright tests on a real stack.
- **Ops**: single-VM production compose (Caddy TLS, Prometheus/Grafana/
  Alertmanager, nightly backups), checksummed migrations, secret-redacting
  logs, SLO alert rules.

## Known gaps / honest limitations

- Dashboard pages beyond Overview/Leads/Sources are mock-backed
  (connectors, rules, replies, settings).
- Notification retry after FAILED is manual-by-design (generation column is
  ready for automatic retries; no scheduler yet).
- Enrichment requires operator-supplied API key and is off by default.
- Reddit connector awaits terms review before enabling OAuth ingestion.
- Single-VM deployment only; the SSE feed assumes one server instance.

## Verification matrix

| Suite | Command | Status |
|---|---|---|
| Lint | `pnpm lint` | ✅ 0 errors |
| Typecheck | `pnpm typecheck` | ✅ 7/7 packages |
| Unit | `pnpm test` | ✅ 424 tests |
| Integration | `pnpm test:integration` | ✅ 76 tests (real Postgres) |
| E2E | `pnpm --filter @openjob/dashboard test:e2e` | ✅ 7/7 (real stack) |
