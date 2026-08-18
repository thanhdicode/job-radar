# Acceptance Test Matrix

## Core

| ID | Scenario | Pass |
|---|---|---|
| CORE-01 | HOT synthetic event | one opportunity + one notification intent + one Telegram alert |
| CORE-02 | same event replay 100x sequential | one observation business effect |
| CORE-03 | same event replay 100x concurrent | one notification intent |
| CORE-04 | exact cross-source copies | one opportunity, multiple observations |
| CORE-05 | generic short similar posts | not falsely merged solely by short text |
| CORE-06 | job seeker with website terms | suppressed/capped |
| CORE-07 | source Markdown/HTML attack | safely escaped |
| CORE-08 | Postgres/app restart | no alert storm |
| CORE-09 | Valkey loss/restart | authoritative data intact/recoverable |

## Performance

| ID | Gate |
|---|---|
| PERF-01 | FastScore P95 <10ms |
| PERF-02 | internal alert P50 <=250ms |
| PERF-03 | internal alert P95 <=750ms |
| PERF-04 | internal alert P99 <=2s target |
| PERF-05 | burst 100 events/s does not crash or grow memory unbounded |

## Threads

- THR-01 RECENT result parses.
- THR-02 overlap polling does not duplicate.
- THR-03 429 increases delay/marks rate-limited.
- THR-04 expired token -> AUTH_REQUIRED.
- THR-05 restart resumes overlap/high-water safely.

## X

- X-01 desired rules reconcile idempotently.
- X-02 matching rule tags retained.
- X-03 missing keepalive/dead socket reconnects.
- X-04 429/quota obeyed.
- X-05 reconnect/replay no duplicate alert.

## Bluesky

- BSKY-01 feed post decoded.
- BSKY-02 irrelevant collections dropped.
- BSKY-03 cursor restart/replay.
- BSKY-04 malformed record doesn't kill whole loop.

## Telegram

- TG-01 URL button opens correct URL.
- TG-02 copy reply renders approved text.
- TG-03 unauthorized callback rejected.
- TG-04 NOT_RELEVANT idempotent.
- TG-05 429 honors Retry-After.
- TG-06 enrichment edits same message.
- TG-07 stale retry marked delayed/expired.

## Android/Facebook

- FB-01 non-Facebook package discarded before persistence/upload.
- FB-02 >=20 notifications in spike.
- FB-03 reboot/background tested.
- FB-04 replayed upload rejected.
- FB-05 revoked device rejected.
- FB-06 content field availability calculated.
- FB-07 open-action success measured.
- FB-08 capability level assigned from data.

## Security

- SEC-01 secret scan passes.
- SEC-02 log redaction tests.
- SEC-03 CSRF/session.
- SEC-04 unsafe URL rejected.
- SEC-05 stale nonce/timestamp rejected.
- SEC-06 XSS/Telegram injection escaped.
- SEC-07 raw credential API never returns secret.

## Operations

- OPS-01 backup succeeds.
- OPS-02 restore succeeds.
- OPS-03 previous release rollback documented/tested.
- OPS-04 individual connector disable works.
- OPS-05 token expiry visible.
- OPS-06 primary connector failure alerts operator.

## Release rule

Any failing CORE/security/data-integrity case blocks production. A failing optional platform connector can be disabled/deferred without blocking the core product.
