# Queue and Real-Time Pipeline

## 1. Key decision

BullMQ/Valkey is for durability and asynchronous work—not a forced five-hop pipeline. The first alert is a short synchronous domain path plus a small DB transaction.

## 2. Queues

Recommended:
- `notify-retry`
- `enrichment`
- `connector-maintenance`
- `digest`
- `retention`
- `reprocess`

Do not create separate hot queues for normalize/score/dedup/persist/notify in MVP.

## 3. Deterministic background job IDs

Examples:
- `notify:<notification_id>`
- `enrich:<opportunity_id>:<enrichment_version>`
- `maint:<source_id>:<task>:<period>`
- `retention:<yyyy-mm-dd>`

Use BullMQ dedup/job ID behavior only as an acceleration layer; DB constraints remain authoritative.

## 4. Retry taxonomy

### Network / remote 5xx
Capped exponential backoff + full jitter.

### 429/rate-limit
Respect `Retry-After` or reset signal. Never retry earlier or rotate accounts to evade.

### Auth
Use documented token refresh if available. If not, transition to `AUTH_REQUIRED` and alert operator.

### Permanent config/schema/permission error
Fail/dead-letter with actionable status. No infinite retry.

## 5. Source idempotency

Authoritative uniqueness:
`(source_id, source_event_id)`.

Valkey may cache recent keys but cannot replace DB guarantee.

## 6. Exact fingerprint

Normalize:
- Unicode NFKC;
- lowercase;
- collapse whitespace;
- normalize tracking parameters where safe;
- retain meaningful amount/contact tokens.

Example:
`sha256(normalized_text + normalized_primary_url_if_any)`.

## 7. Near-duplicate

Start with bounded, explainable heuristics:
- token shingles;
- SimHash/MinHash-style signature;
- distinctive URL/phone/contact overlap;
- author + time proximity.

Compare only within a bounded recent window (e.g. 48h configurable).

Never merge generic short messages such as “cần dev gấp” solely because they look similar.

## 8. Merge policy

When new observation joins existing opportunity:
- append source observation;
- update last observed;
- preserve first publication/detection;
- recompute current score if new evidence improves it;
- do not send second Telegram alert if already HOT/CRITICAL.

If a previous REVIEW becomes HOT because of new evidence, prefer editing/escalating the existing alert if one exists rather than duplicate spam.

## 9. Backpressure

Expose:
- waiting;
- active;
- failed;
- oldest job age;
- throughput;
- retry rate.

If enrichment queue is overloaded:
- pause/shed enrichment;
- keep hot alerts flowing.

## 10. Replay

Admin replay inputs:
- IDs/source/time range;
- target scoring version;
- `sendNotifications=false` default.

A replay must never resend social/Telegram activity unless an explicit separate operator flag enables a controlled notification test.

## 11. Recovery after Valkey loss

Postgres can reconstruct:
- pending/failed notification retries;
- enrichment jobs for eligible opportunities;
- recent dedup cache.

Checkpoint correctness is not stored solely in Valkey.

## 12. Graceful shutdown

Connector process:
1. stop accepting new source work where protocol permits;
2. finish or cancel in-flight event safely;
3. persist safe checkpoint;
4. close stream/client;
5. close DB/Valkey;
6. exit within configured shutdown grace.

If safe checkpoint cannot be confirmed, prefer replay overlap after restart rather than advancing and losing events.
