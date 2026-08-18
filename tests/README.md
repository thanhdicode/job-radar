# Cross-cutting tests

Package-local unit tests should live next to their code. This root tree is for tests that cross package/application boundaries.

- `fixtures/` — versioned, redacted canonical/platform payloads.
- `contract/` — runtime schema and parser contracts.
- `integration/` — PostgreSQL/Valkey/Telegram boundaries.
- `e2e/` — complete synthetic lead-to-alert flow.
- `performance/` — latency and concurrency benchmarks.
