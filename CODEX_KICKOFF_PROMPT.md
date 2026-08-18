# Codex Kickoff Prompt

Copy this into Codex after putting the documentation pack in the repository.

---

You are the lead implementation engineer for **JobRadar**.

Before writing code, read:
- `AGENTS.md`
- `MASTER_PLAN.md`
- `01_PRODUCT_REQUIREMENTS.md`
- `02_SYSTEM_ARCHITECTURE.md`
- `04_EVENT_SCHEMA_AND_API_CONTRACTS.md`
- `05_DATABASE_SCHEMA.md`
- `06_QUEUE_AND_REALTIME_PIPELINE.md`
- `07_SCORING_AND_CLASSIFICATION.md`
- `14_TESTING_STRATEGY.md`
- `16_ROADMAP_AND_BACKLOG.md`

Treat them as implementation contracts. Do not redesign the architecture unless a verified technical constraint requires it; if it does, update an ADR first.

## First mission: Phase 0 only

Build a complete vertical slice:

`SyntheticConnector -> canonical event -> normalize -> FastScore -> idempotency/dedup -> PostgreSQL opportunity/observation/score/notification intent -> Telegram notifier -> feedback callback -> metrics`

Do not start Threads, X, Facebook, or the dashboard until Phase 0 passes.

## Required foundation

- Node.js 24 LTS
- pnpm workspace
- TypeScript strict
- Fastify v5
- PostgreSQL 18
- Valkey + BullMQ
- grammY
- Docker Compose
- committed DB migrations

## Required Phase 0 proof

1. Same source event replayed **100 times concurrently** creates one source observation business effect and one Telegram notification intent.
2. HOT synthetic buyer post produces exactly one Telegram alert.
3. Job-seeker/self-promotion sample is suppressed/capped.
4. Malicious Telegram formatting is escaped.
5. Metrics expose hot-path latency.
6. No LLM is called.
7. No secret is committed/logged.
8. Clean-clone setup is documented.
9. Build/lint/typecheck/tests pass.

## Work method

Implement in small checkpoints. After each:
- run tests/typecheck/lint;
- fix failures;
- keep docs current.

At completion report:
- architecture implemented;
- commands to run;
- required env names;
- migration status;
- tests;
- measured synthetic latency;
- known gaps before Phase 1.

Do not implement unauthorized scraping, anti-detection, CAPTCHA bypass, account/proxy evasion, token extraction, or generalized auto-commenting.

---
