# Implementation Roadmap and Backlog

Codex should execute in this order unless owner explicitly reprioritizes.

## Phase 0 — Foundation / Vertical Slice

### P0.1 Repository bootstrap
Deliver:
- pnpm workspace;
- Node 24 engine;
- TS strict;
- formatter/lint;
- test runner;
- Docker Compose Postgres 18 + Valkey;
- CI skeleton.

DoD:
- clean clone -> documented setup -> build/test pass.

### P0.2 Typed configuration
- env schema;
- connector-specific config;
- safe startup errors;
- Pino redaction;
- `.env.example`.

DoD:
- disabled connector can omit its token;
- enabled connector cannot start with invalid config;
- secret values never printed.

### P0.3 Database migrations
Implement core tables/constraints from DB spec.

DoD:
- blank DB applies all migrations;
- schema integration tests pass.

### P0.4 Contracts package
- canonical event;
- normalized observation;
- FastScore result;
- connector health/error;
- open action.

DoD:
- versioned JSON fixtures + runtime validation.

### P0.5 Normalizer + FastScore
- Vietnamese accent-preserving and folded form;
- seed keyword pack;
- category-once weights;
- hard negatives;
- evidence.

DoD:
- initial 50+ test corpus;
- deterministic snapshots.

### P0.6 Idempotency/dedup
- source event unique key;
- exact fingerprint;
- bounded near-dedup;
- hot DB transaction.

DoD:
- 100 concurrent same-event calls -> one observation/notification intent.

### P0.7 Telegram
- test bot;
- alert renderer;
- escaping;
- URL open;
- copy reply;
- save/not relevant/contacted;
- callback owner restriction.

DoD:
- synthetic HOT -> exactly one actionable alert.

### P0.8 Metrics/benchmark
- latency histograms;
- event/band/duplicate counters;
- synthetic benchmark command.

**Phase 0 exit gate:** all acceptance CORE cases + latency target.

---

## Phase 1 — Threads

### P1.1 Official API auth/config
Document current developer setup; token storage.

### P1.2 Query planner
Compile active keyword packs into a manageable query set.

### P1.3 Adaptive RECENT scheduler
- jitter;
- overlap;
- high-water state;
- rate-limit adaptation.

### P1.4 Parser/error fixtures
Normal, missing field, 401, 403, 429, 5xx.

### P1.5 Soak/runbook
24h controlled run.

Exit:
- no checkpoint loss;
- no duplicates from overlap;
- auth/rate-limit visible.

---

## Phase 2 — X and Bluesky

### P2.1 X desired rule model
Rule tags linked to pack/version.

### P2.2 X remote reconciliation
Add/delete diff and safe activation.

### P2.3 X stream client
Keepalive, reconnect, current official backoff.

### P2.4 Bluesky firehose
Feed-post decode, cursor/replay.

### P2.5 Chaos tests
Disconnect/restart/duplicate.

Exit:
- self-recovering streams without alert storms.

---

## Phase 3 — Community connectors

- P3.1 Mastodon instance stream.
- P3.2 Telegram authorized community.
- P3.3 Discord Gateway.
- P3.4 common community/source metadata.
- P3.5 source-specific priors/analytics hooks.

Exit:
- at least one production community source.

---

## Phase 4 — Facebook Android

### FB-0 — feasibility diagnostic (mandatory)
Deliver `FACEBOOK_SPIKE_RESULT.md`:
- field availability;
- classification usefulness;
- open-action success;
- P50/P95/max push delay;
- background reliability;
- recommended capability level.

Only if useful:
- FB-1 pairing/security;
- FB-2 notification listener/minimizer;
- FB-3 immediate upload + WorkManager retry;
- FB-4 bridge API;
- FB-5 Telegram/companion open flow;
- FB-6 24h soak.

---

## Phase 5 — Dashboard

- owner auth;
- overview;
- lead inbox/detail;
- sources;
- rules;
- reply templates;
- analytics/outcomes;
- devices/settings;
- SSE updates.

Dashboard remains outside hot path.

---

## Phase 6 — Enrichment

- provider-neutral interface;
- strict JSON output;
- timeout/retry/cost limits;
- enrichment worker;
- Telegram edit;
- evaluation;
- kill switch.

Exit:
- disabling enrichment has zero effect on core alert capability.

---

## Phase 7 — Secondary sources

- Reddit access/terms review;
- approved RSS/public-source registry;
- RSSHub sidecar if useful/license reviewed;
- Crawlee only on approved sites;
- optional YouTube.

---

## Global Definition of Done

For every ticket:
- implementation complete;
- relevant unit/contract/integration test;
- typecheck/lint/build green;
- metrics/error handling;
- no secret leak;
- docs/runbook updated;
- migration tested if applicable;
- no disabled failing test;
- no correctness-changing TODO hidden in code;
- manual verification steps documented.
