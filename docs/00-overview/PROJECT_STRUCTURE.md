# Project Structure Contract

## Root authority
- `AGENTS.md`: mandatory rules for coding agents.
- `MASTER_PLAN.md`: product/architecture single source of truth.
- `CODEX_KICKOFF_PROMPT.md`: first-session implementation prompt.

## `apps/server`
Single deployable Node/Fastify modular monolith for the backend MVP. Internal modules may have lifecycle boundaries, but they share one process unless a measured need justifies a split.

Recommended eventual internal shape:

```text
src/
├─ bootstrap/
├─ http/
├─ modules/
│  ├─ ingestion/
│  ├─ connectors/
│  │  ├─ synthetic/
│  │  ├─ threads/
│  │  ├─ x/
│  │  ├─ bluesky/
│  │  ├─ mastodon/
│  │  ├─ telegram-community/
│  │  └─ discord/
│  ├─ telegram/
│  ├─ bridge/
│  └─ health/
└─ jobs/                    # background/non-critical BullMQ consumers
```

Connector modules must terminate at the common ingestion boundary; they must not duplicate scoring, dedup, persistence or notification logic.

## `packages/contracts`
Canonical event schema, normalized observation, score result, open-action, error/health contracts and versioned fixtures.

## `packages/config`
Typed env parsing and validation. Disabled connectors may omit credentials; enabled connectors fail safe when credentials are invalid.

## `packages/database`
PostgreSQL client, migrations and repository/transaction primitives. No destructive auto-migration on application startup.

## `packages/core`
Pure/deterministic domain logic: normalization, keyword evidence, FastScore, exact fingerprint and bounded near-dedup algorithms. Prefer dependency-free pure functions where practical.

## `packages/observability`
Pino configuration/redaction, Prometheus metrics and optional OpenTelemetry helpers.

## `apps/dashboard`
Next.js control plane only. It cannot be a dependency of ingestion or Telegram alerting.

## `apps/android-companion`
Native Kotlin. Separate build system; notification access is explicitly user granted. No Facebook DOM crawler/private API reverse engineering.

## `tests`
- `fixtures`: versioned redacted external payloads/events.
- `contract`: schemas and connector parsing.
- `integration`: Postgres/Valkey/Telegram boundary behavior.
- `e2e`: complete synthetic vertical slice.
- `performance`: internal latency/concurrency benchmarks.

## `infra`
Local/server infrastructure configuration, not application business logic.
