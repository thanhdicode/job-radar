# Testing Strategy

## 1. Unit tests

No network:
- Unicode/accent normalization;
- phrase matcher;
- category-once scoring;
- hard-negative precedence;
- freshness;
- fingerprint;
- near-dedup;
- reply placeholder validation;
- Telegram escaping;
- config/error classification.

## 2. Connector contract tests

Fixture-driven:
- valid source payload -> canonical event;
- optional fields missing;
- unknown/new fields;
- malformed payload;
- auth error;
- 429;
- 5xx;
- edit/delete/repost semantics where relevant.

Fixtures must be redacted and committed safely.

## 3. Integration tests

Use real ephemeral Postgres + Valkey:
- migrations;
- observation unique constraint;
- hot transaction;
- notification intent;
- BullMQ retry;
- feedback callback;
- config version cache invalidation.

## 4. Idempotency concurrency tests

Mandatory:
- same event 100 times sequential -> one notification intent;
- same event 100 times concurrent -> one;
- crash/retry -> one;
- exact cross-source copies -> one opportunity/multiple observations.

## 5. Crash-point tests

Inject faults:
- before DB commit;
- after commit/before Telegram;
- after Telegram accepted/before SENT update;
- during checkpoint;
- during enrichment.

Document reconciliation behavior; no alert storm.

## 6. Scoring corpus

Before MVP:
- 200+ Vietnamese;
- 100+ English.

CI outputs:
- precision/recall;
- confusion;
- band distribution;
- changed labels vs previous scorer.

HOT+ precision below 85% fails release.

## 7. Latency benchmark

Synthetic realistic texts:
- normal 10 events/s;
- bursts 50/s and 100/s.

Measure:
- FastScore;
- DB transaction;
- internal alert path.

Use Telegram stub for deterministic benchmark and a separate real test-chat benchmark.

Targets:
- FastScore P95 <10ms;
- internal alert P95 <=750ms nominal;
- no unbounded memory growth.

## 8. Connector soak

Each production connector before enabling:
- >=24h controlled run;
- process restart;
- network disconnect;
- DNS failure;
- 429;
- auth expiry;
- remote 5xx;
- checkpoint recovery;
- duplicate check.

## 9. Android hardware tests

Emulator is not enough for Facebook behavior.

Test:
- permission grant/revoke;
- only Facebook package captured;
- bundle/summary;
- reboot;
- screen off;
- offline/online;
- battery modes;
- local queue;
- forged/replayed server request;
- open action expiry.

## 10. Security tests

- secret redaction;
- forged Android event rejected;
- stale timestamp/nonce rejected;
- unauthorized Telegram callback rejected;
- malicious HTML/Markdown escaped;
- unsafe URL protocol rejected;
- CSRF/session;
- login rate-limit;
- raw HTML never rendered.

## 11. Migration tests

Every schema PR:
- blank DB up;
- app boot;
- representative existing DB upgrade;
- rollback/forward strategy documented.

## 12. CI write safety

CI never comments/posts/replies on third-party platforms. Use mocks/fixtures/read-only test access. Real platform smoke tests must be explicit, controlled, and non-spammy.
