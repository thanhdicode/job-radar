# System Architecture

## 1. Style

Use a **modular monolith + isolated connector processes**. One codebase and domain model; connectors may run in separate containers/processes for fault isolation. Do not create independently deployed business microservices in MVP.

## 2. Logical modules

### API / Control Plane
- dashboard API;
- source/rule configuration;
- lead query/feedback/outcomes;
- Android bridge ingest;
- Telegram webhook callback;
- health/readiness.

### Connector Runner
Each connector implements the same adapter lifecycle:
`validateConfig -> start -> emit -> health -> stop`.

### Opportunity Engine
Pure/domain-heavy:
- normalize;
- FastScore;
- source-event idempotency;
- exact/near dedup;
- opportunity merge;
- alert decision.

### Telegram Gateway
- render/escape;
- send/edit;
- callback correlation;
- retry classification.

### Async Worker
- enrichment;
- notification retries;
- retention;
- digests;
- reprocessing.

### Persistence
- Postgres repositories/transactions;
- Valkey/BullMQ adapter.

### Observability
- structured logs;
- Prometheus metrics;
- optional OTel spans.

## 3. Deployment

```text
Internet
  |
TLS reverse proxy
  +-- API/Webhooks
  +-- Web dashboard

connector-threads --+
connector-x --------+--> PostgreSQL 18
connector-bluesky --+--> Valkey/BullMQ
connector-others ---+

worker -------------> optional enrichment provider

Prometheus <--- services
Grafana -----> Prometheus
```

The dashboard is never needed for a connector already running.

## 4. Hot-path sequence

`receive -> validate -> normalize -> idempotency lookup -> FastScore -> fingerprint -> DB transaction -> notification intent -> commit -> Telegram send -> record SENT`

Async enrichment starts only after send intent is durable.

## 5. Configuration cache

- Active config version is immutable.
- Processes cache it in memory.
- Valkey pub/sub or lightweight version polling invalidates cache.
- Reload is atomic.
- If reload fails, keep last known-good config and mark degraded.

## 6. Failure isolation

- one connector crash cannot kill others;
- auth failure disables/degrades only that source;
- Postgres outage pauses safely instead of dropping data;
- Telegram outage leaves durable pending notification intent;
- enrichment backlog never blocks hot alerts.

## 7. Consistency

### Source event
DB unique `(source_id, source_event_id)` is authoritative.

### Notification
Unique `(opportunity_id, channel, generation)` prevents duplicate sends from replay logic.

### Cross-source near dedup
Eventually consistent but bounded in a recent window; exact duplicates should converge deterministically.

## 8. Time

- DB: `timestamptz` UTC.
- UI default timezone: Asia/Ho_Chi_Minh.
- Latency measurement uses monotonic duration plus UTC wall-clock markers.

## 9. Text representations

Persist:
- `text_original` immutable;
- `text_normalized`;
- `text_search` accent-folded/search-safe.

Never replace original with AI-cleaned content.

## 10. Architecture tests

CI should enforce:
- scoring/domain package has no network/LLM imports;
- connectors cannot import each other;
- web package cannot be dependency of domain/backend packages;
- an LLM provider call inside hot-path test fails the test.

## 11. Scale path

Only when measured:
1. split connectors into more processes;
2. shard polling queries;
3. increase async workers;
4. add DB read replica for dashboard;
5. partition large tables;
6. consider a heavier event log only if sustained volume/replay requirements justify it.
