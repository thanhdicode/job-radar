# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

**OpenJob** — real-time opportunity-intelligence engine. Connectors watch public
job feeds (social firehose, community chat, job boards, ATS boards, RSS), a
deterministic scoring engine classifies every post, duplicates collapse across
sources, and one Telegram alert goes out per opportunity.

pnpm workspace, Node `>=24 <25`, TypeScript strict. Server = Fastify 5 +
PostgreSQL 18 + Valkey/BullMQ. Dashboard = Next.js 14 (read-only control plane).
The repo directory is still named `job-radar`; package names are `@openjob/*`
and the compose project is `openjob` (the `job-radar_*` volumes are orphans).

## Commands

```bash
pnpm install
docker compose up -d postgres valkey    # postgres on :55432, valkey on :56379 (host ports)
pnpm db:migrate                         # checksummed, idempotent
pnpm dev                                # server only, :3000 — dashboard runs separately
pnpm check                              # lint + typecheck + test
```

| Task | Command |
|---|---|
| Unit tests (all packages) | `pnpm test` |
| Single test file | `pnpm --filter @openjob/server test src/modules/telegram/renderer.test.ts` |
| Single test by name | `pnpm --filter @openjob/core test -t "each category at most once"` |
| Integration (real Postgres) | `pnpm test:integration` — needs `docker compose up -d postgres` |
| Dashboard E2E (Playwright) | `pnpm --filter @openjob/dashboard test:e2e` |
| Dashboard dev | `pnpm --filter @openjob/dashboard dev` (port printed at startup) |
| Lint / typecheck / build | `pnpm lint` · `pnpm typecheck` · `pnpm build` |
| Migrations | `pnpm db:migrate` · `pnpm db:status` |
| Benchmarks | `pnpm benchmark:hot` · `pnpm benchmark:stream` · `pnpm benchmark:x` |
| Dev fixture injection | `curl -X POST localhost:3000/dev/synthetic -H 'content-type: application/json' -d '{"fixtureId":"hot-vi-001"}'` |

`.env` lives at the repo root and is loaded by `loadLocalEnv()` in
`apps/server/src/server.ts` (existing `process.env` wins). Integration tests
default to `postgresql://openjob:openjob_dev@localhost:55432/openjob`;
dashboard E2E reads admin credentials out of the root `.env` and boots the real
Fastify server on :4010 plus Next dev on :3001.

**Build shared packages before typechecking or testing on a fresh checkout.**
Workspace packages (`@openjob/core`, `@openjob/contracts`, …) resolve through
their `dist/` entry points, which is gitignored — CI runs
`pnpm -r --filter "./packages/**" run build` first for exactly this reason.
Consequence when editing: **change `packages/*/src` → rebuild that package
(or `pnpm build`) before server tests observe it**, otherwise you are testing
stale code.

`secretlint` runs in CI (`secretlint '**/*.ts' '**/*.js' '**/*.json'`) but is
not a local dependency — install it globally to reproduce a scan locally.

## Architecture

### The hot path

`processOpportunity()` in `packages/core/src/process-opportunity.ts` is the
single entry point every connector funnels into. Order is fixed:

1. `normalizeEvent()` — NFKC, accent folding, fingerprints (`packages/core/src/normalizer.ts`)
2. canonical cross-source dedup key → `observation.metadata.dedupKey`
3. `scoreObservation()` — deterministic FastScore, optional feedback-loop weights
4. Simhash near-dedup — **only** for events with no canonical key (see below)
5. `repo.processIngestion()` — one Postgres transaction: observation + score + notification intent
6. Telegram dispatch **after commit**, then persist the receipt

SLOs: FastScore P95 < 10 ms, connector→alert P95 ≤ 750 ms. See
`docs/benchmarks.md`. Notification intents are durable before dispatch, so a
crash replays into the idempotency keys instead of double-alerting.

### Connector boundary

Connectors live in `apps/server/src/modules/connectors/<name>/` and are
composed by a `create<Name>Runtime()` factory in that folder's `-bootstrap.ts`.
The runtime receives `processDeps` (`ProcessDeps` from `@openjob/core`) and
hands raw events to `processOpportunity` — connectors never score, persist, or
notify directly. Shared streaming helpers live in `connectors/shared/`:
`checkpoint-store.ts` (resume position), `reconnect-backoff.ts`, and
`candidate-gate.ts` (high-recall lexical admit/reject gate used by Bluesky and
Mastodon to keep obviously irrelevant posts out of Postgres).

Each connector emits a `RawOpportunityEvent` (`packages/contracts/src/events.ts`)
whose `sourceId` is the **fixed UUID of a seeded `sources` row**, not a name —
e.g. `ATS_SOURCE_ID = '00000000-0000-0000-0000-000000000041'` in
`ats-mapper.ts`. To add a connector: create the module folder, add its config to
`packages/config/src/config.ts`, add a seed migration inserting its `sources`
row, register the runtime in `server.ts` (gated on `config.<x>.enabled`),
register its `healthProvider` in the `connectors` map, and update
`docs/connectors.md`. `CONTRIBUTING.md`'s connector section describes a
`connectors/` top-level package layout that does not exist — `docs/connectors.md`
reflects reality.

Telegram is the only dispatch channel today (`NotificationDispatcher` in
`packages/contracts/src/notification.ts`, with an optional `editMessageText`
used by async enrichment). With no bot token configured, `FakeNotifier` no-ops,
so the pipeline runs end-to-end without credentials.

### Scoring

`packages/core/src/scoring.ts` + `keywords.ts`. Bands CRITICAL ≥ 90, HOT ≥ 75,
REVIEW ≥ 55, STORE_ONLY below. Each category contributes its weight **at most
once** regardless of how many of its terms match (ADR-007) — this is what makes
keyword stuffing ineffective and the 100-point scale meaningful. Hard negatives
(job seekers, self-promo, courses) suppress the event outright.

The feedback loop (`apps/server/src/modules/feedback/`, backed by
`PostgresFeedbackStore`) refreshes per-category weight overrides every 5 minutes
in `server.ts` and passes them through `processDeps.weightOverrides`.

### Dedup

Two mechanisms, and the split matters:
- **Canonical key** (`dedup-key.ts`, company + title) → cross-source merge in
  `OpportunityRepository.doIngestion`. Concurrent same-job posts from different
  boards are serialized by a transaction-scoped `pg_advisory_xact_lock`, and the
  second post attaches to the existing opportunity, appending to `source_refs`
  instead of creating a duplicate lead.
- **Simhash near-dedup** (`near-dedup.ts`) → applied *only* when there is no
  canonical key. Running it on canonical-key events would drop the second board's
  copy before the merge could record it.

### Packages

`contracts` (canonical types, no logic) · `config` (Zod-validated env contract —
every env var is declared there, so a new var must be added in two places:
`config.ts` and `.env.example`) · `core` (pure domain: normalize, score, dedup,
process) · `database` (pg pool, migrator, `OpportunityRepository`) ·
`observability` (Pino with redaction, Prometheus hot-path metrics).

### Migrations

`packages/database/migrations/NNN_name.sql`, applied in order, one transaction
each, under an advisory lock. Applied files are checksummed (SHA-256,
CRLF-normalized so Windows and Linux checkouts agree) and verified on later
runs — **never edit an applied migration; add a new numbered file.** The
migrator is idempotent and runs on startup in some paths.

### Server composition

`apps/server/src/server.ts` is a large explicit assembly: parse config → pool →
repo/dedup/clock/metrics → notifier → `processDeps` → each connector runtime
(gated on its `*_ENABLED` flag) → bridge/dashboard/enrichment/replies →
`buildApp(ctx)`. `apps/server/src/app.ts` registers routes;
`AppContext` in `modules/health/routes.ts` is the shared dependency bag.
Everything is single-tenant: one hardcoded `DEFAULT_WORKSPACE_ID`.

Routes: `/health/live`, `/health/ready`, `/health/connectors`, `/metrics` (on
the API port — `METRICS_PORT` exists in the env contract but no second listener
binds it), `/api/*` dashboard control plane, `/api/android/*` bridge,
`/api/feedback`, `/webhooks/telegram` (alert-bot callbacks),
`/webhooks/telegram-source/:pathSecret`, `/api/internal/fb-event` (crawler
push), and `/dev/synthetic` + `/dev/synthetic/fixtures` (dev only — `app.ts`
does not register synthetic or an unsecreted Telegram webhook when
`NODE_ENV=production`). The global rate limiter is 100 req/min, so
high-volume source webhooks declare their own `config.rateLimit` (600/min) —
new webhook receivers should do the same rather than inherit the global cap.

Async enrichment (BullMQ on Valkey, opt-in) edits the already-sent Telegram
message. It is off by default and must stay off the alert path.

### Sidecars (opt-in compose profiles)

`apps/fb-crawler` (Python/Playwright, profile `fb-crawler`, webhooks into the
server) · `apps/jobspy-service` (Python scraper, profile `jobspy`, ToS risk —
personal use only) · `apps/android-companion` (Kotlin notification bridge).

## Conventions and invariants

- **No LLM before the first Telegram send** (ADR-006). Deterministic scoring
  only on the hot path; everything AI-shaped is post-delivery and optional.
  ADRs live in `docs/02-architecture/17_ARCHITECTURE_DECISIONS.md`.
- TypeScript is strict with `exactOptionalPropertyTypes`,
  `noUncheckedIndexedAccess`, and `verbatimModuleSyntax`. The visible
  consequences in this code: optional properties are built with the
  `...(x !== undefined ? { x } : {})` spread idiom rather than `x: undefined`,
  type-only imports must use `import type`, and indexed access yields
  `T | undefined`.
- `@typescript-eslint/no-explicit-any` is an ESLint **error**. `no-console`
  warns except for `warn`/`error`.
- Treat all external text as untrusted (`unknown` + Zod at boundaries); request
  bodies are capped at 256 KB. Keep HTTP timeouts, cancellation, bounded and
  classified retries, UTC timestamps, idempotency, and checkpoint behavior
  intact when touching a connector.
- Secrets never reach logs: Pino redaction paths are listed in
  `packages/observability/src/logger.ts` — add a path there when introducing a
  new secret-shaped field.
- Tests are colocated as `src/**/*.test.ts`; integration tests live in
  `apps/server/test/integration/` and run against real Postgres (they call
  `runMigrations` themselves, not mocks). Dashboard E2E is
  `apps/dashboard/e2e/`.
- Prettier: 100 cols, single quotes, trailing commas, 2 spaces.

## Reference docs

`MASTER_PLAN.md` (root) is authoritative per `docs/README.md`; `STATUS.md` is
the honest capability snapshot (including known gaps: mock-backed dashboard
pages, manual notification retry, Reddit awaiting terms review, single-VM
only). `docs/architecture.md`, `docs/scoring.md`, `docs/connectors.md`,
`docs/DEPLOYMENT.md`, and `docs/job-sources/catalog.md` cover their areas
accurately. `CHANGELOG.md` records recent behavior changes worth reading before
touching the pipeline.
