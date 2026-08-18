# Implementation Order

## Phase 0 — Core vertical slice
Synthetic connector -> canonical event -> normalize -> FastScore -> idempotency/dedup -> PostgreSQL -> Telegram -> feedback -> metrics.

**Gate:** all CORE acceptance tests; 100 concurrent identical events produce one observation/notification intent; lint/typecheck/tests/build green; latency benchmark reported.

## Phase 1 — Threads
Official keyword search with `RECENT`, adaptive polling, overlap/high-water mark, current auth/rate-limit handling.

**Gate:** 24h controlled soak; no overlap duplicates; auth/rate-limit failures observable; restart checkpoint safe.

## Phase 2 — X + Bluesky
X filtered stream/rule reconciliation; Bluesky firehose/relay path; reconnect/cursor/replay and chaos tests.

## Phase 3 — Community connectors
Mastodon, authorized Telegram communities, authorized Discord servers.

## Phase 4 — Facebook Android
First run **FB-0 diagnostic only**. Measure real Facebook Android notification fields, open-action viability and delivery latency. Production bridge work proceeds only if the spike proves useful.

## Phase 5 — Dashboard
Next.js control plane after ingestion is already valuable and stable.

## Phase 6 — AI enrichment
Provider-neutral slow path; never block first alert.

## Phase 7 — Secondary sources
Reddit only after current terms/access review; approved RSS/public sources; Crawlee/RSSHub only where permitted.

## Working rule
Only one phase is active at a time. A phase becomes `PASS` only after its Definition of Done is demonstrated. Do not use “continue building the whole project” as an instruction to the coding agent.
