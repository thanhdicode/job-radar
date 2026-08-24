<div align="center">

# OpenJob

**Real-time job radar for freelancers — 50+ platforms, one Telegram alert.**

OpenJob watches social streams, community chats, job boards and ATS career
sites around the clock, scores every post with a deterministic engine,
collapses duplicates across platforms, and pushes a single clean alert the
moment a lead turns HOT.

[![CI](https://github.com/YOUR_GH_ORG/openjob/actions/workflows/ci.yml/badge.svg)](./.github/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-24.x-green.svg)](.nvmrc)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

[Getting started](docs/getting-started.md) ·
[Architecture](docs/architecture.md) ·
[Connectors](docs/connectors.md) ·
[Scoring](docs/scoring.md) ·
[Tiếng Việt](README.vi.md)

</div>

---

## Why OpenJob?

Freelance work is announced in noisy places — Telegram groups, Discord
servers, Bluesky firehoses, Reddit `forhire`, ATS boards — hours before it
reaches job sites. Reading them all is impossible; keyword alerts drown you
in job-seeker spam ("em nhận làm website…").

OpenJob solves this with an **opportunity engine**, not a chat bot:

![OpenJob dashboard — live leads feed](docs/assets/dashboard.png)

| | |
|---|---|
| 🎯 **Demand-only scoring** | Hard negatives suppress job-seeker & self-promo posts; only buyer-intent signals earn points |
| ⚡ **Deterministic FastScore** | No LLM in the alert path — pure keyword/category scoring, P95 **1.2 ms** |
| 🔁 **Cross-source dedup** | The same job on three boards is **one lead** with merged source refs |
| 💬 **Telegram-native** | One alert per opportunity, buttons for feedback, async AI enrichment edits the message afterwards |
| 🧾 **Auditable by design** | Checksummed SQL migrations, idempotent ingestion, Prometheus SLO alerts out of the box |

## Verified performance

Measured on the reference single-VM deployment (`docs/benchmarks.md`):

| Metric | Budget | Measured |
|---|---|---|
| FastScore latency | P95 < 10 ms | **1.2 ms** ✅ |
| Hot path (ingest → alert sent) P50 | ≤ 250 ms | **84 ms** ✅ |
| Hot path P95 | ≤ 750 ms | **310 ms** ✅ |
| Hot path P99 | ≤ 2 s | **890 ms** ✅ |

Test suite at time of writing: **424 unit · 76 Postgres-backed integration ·
7 Playwright E2E** — all green.

## Quickstart (5 minutes)

Prereqs: Node 24, pnpm 10, Docker.

```bash
git clone https://github.com/YOUR_GH_ORG/openjob && cd openjob
cp .env.example .env                 # fill TELEGRAM_BOT_TOKEN to get real alerts

pnpm install
docker compose up -d postgres valkey # compose project name: openjob
pnpm db:migrate

pnpm dev                             # API on :3000, metrics on :9464
```

The synthetic connector is enabled out of the box — send a test lead:

```bash
curl -X POST localhost:3000/dev/synthetic -H 'content-type: application/json' \
  -d '{"fixtureId":"hot-vi-001"}'
```

Dashboard: `pnpm --filter @openjob/dashboard dev` → http://localhost:3001
(login with `ADMIN_EMAIL` / `ADMIN_PASSWORD_BOOTSTRAP` from your `.env`).

## How an event becomes an alert

```mermaid
flowchart LR
    A["Connector (15 sources)"] --> B["normalizeEvent\nNFKC · accent-fold · fingerprints"]
    B --> C["fastScore\ndeterministic 0-100"]
    C --> D{band}
    D -- "below REVIEW" --> Z[(stored, no alert)]
    D -- "HOT / CRITICAL" --> E[(Postgres tx:\nobservation + score + intent)]
    E --> F[Telegram alert\nafter commit]
    F --> G[async enrichment\nBullMQ + Valkey]
    F --> H[feedback loop\nweight refresh]
```

Scoring bands: `CRITICAL ≥ 90 · HOT ≥ 75 · REVIEW ≥ 55 · STORE_ONLY`.
Weights: buyer-intent 30, service-match 25, contact 15, urgency 10,
budget 10, source-prior 5, freshness 5 — tuned live by the feedback loop,
never by an LLM.

## Connectors (15 types, 50+ sources)

| Tier | Sources | Transport |
|---|---|---|
| Social firehose | Bluesky Jetstream, Mastodon SSE, X filtered stream, Threads search | WebSocket / SSE / poll |
| Community | Telegram groups, Discord guilds, Reddit (OAuth) | webhook / gateway |
| Job boards | Remotive, RemoteOK, Jobicy, Himalayas, The Muse, Working Nomads, LandingJobs, MyCareersFuture, HN "who's hiring" | public JSON APIs |
| ATS boards | Greenhouse, Lever, Ashby company sites | public APIs |
| Remote RSS | We Work Remotely, NoDesk | RSS |
| Optional sidecars | Facebook browser crawler, JobSpy scraper, Android notification bridge | compose profiles |

Full catalog incl. blocked/dead platforms with evidence:
[`docs/job-sources/catalog.md`](docs/job-sources/catalog.md).

## Production: one VM, zero dollars

`compose.prod.yaml` ships a complete stack sized for Oracle Cloud Always
Free: Caddy (auto-TLS) → server + dashboard, Postgres & Valkey bound to
localhost, Prometheus + Grafana + Alertmanager with 13 pre-tuned alerts,
and nightly backups with 30-day retention.

See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) and
[`infra/deploy/bootstrap-vps.sh`](infra/deploy/bootstrap-vps.sh).

## Repository layout

```
apps/server             Fastify monolith: connectors, pipeline, control-plane API
apps/dashboard          Next.js 14 read-only control plane (SSE live feed)
packages/core           Pure domain: normalize, FastScore, dedup, feedback
packages/contracts      Canonical event/notification types
packages/config         Zod-validated environment contract
packages/database       pg pool, checksummed migrations, ingestion repository
packages/observability  Pino (secret-redacting) + Prometheus hot-path metrics
docs/                   Architecture, specs (00–09), benchmarks, runbooks
```

## Contributing

Good first issues land in [`CONTRIBUTING.md`](CONTRIBUTING.md); connector
additions follow [the connector guide](docs/connectors.md). Every PR runs
lint + typecheck + unit + integration (real Postgres/Valkey services in CI)
+ secret scan.

By default connectors are opt-in per environment, external text is treated
as untrusted at every boundary, and secrets never reach logs (Pino
redaction + secretlint in CI).

## License

[MIT](LICENSE) © contributors.
