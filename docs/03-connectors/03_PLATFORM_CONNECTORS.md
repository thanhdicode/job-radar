# Platform Connector Specification

## 1. Common contract

Every platform adapter emits only canonical events; platform JSON does not leak into the domain engine.

```ts
export interface Connector {
  readonly type: ConnectorType;
  validateConfig(input: unknown): Promise<ValidationResult>;
  start(ctx: ConnectorContext): Promise<void>;
  stop(reason: string): Promise<void>;
  health(): Promise<ConnectorHealth>;
}
```

`ConnectorContext` supplies:
- `emit(event)`;
- checkpoint store;
- logger;
- metrics;
- cancellation signal.

Requirements:
- stable `sourceEventId` whenever platform supplies one;
- parser/schema version;
- checkpoint only after safe handoff;
- classified errors;
- full-jitter backoff;
- no tight infinite retry;
- state transitions logged/metered.

Health states:
`DISABLED | STARTING | RUNNING | DEGRADED | RATE_LIMITED | AUTH_REQUIRED | FAILED | STOPPED`.

Standard error codes:
`AUTH_INVALID`, `AUTH_EXPIRED`, `PERMISSION_DENIED`, `RATE_LIMIT`, `QUOTA_EXHAUSTED`, `REMOTE_5XX`, `NETWORK_TIMEOUT`, `PARSE_SCHEMA_CHANGED`, `CHECKPOINT_INVALID`, `CONFIG_INVALID`, `POLICY_DISABLED`.

---

## 2. Threads — GO

### Official access path
Use current official Threads API keyword search:
`GET https://graph.threads.net/keyword_search`.

At research date, official Meta workspace documents:
- `q`;
- `search_type=TOP|RECENT`;
- `search_mode=KEYWORD|TAG`;
- `limit`;
- date filters where supported;
- fields such as ID, permalink, username, text, timestamp;
- `threads_keyword_search` permission.

### Query plan
Do not create one API call per every synonym. Build query packs around high-value buyer-intent/service phrases and measure actual API semantics.

Per query state:
- query ID;
- config version;
- last request/success;
- high-water source timestamp;
- recent returned IDs;
- current interval;
- rate-limit/quota state.

### Scheduler
- configurable base interval;
- jitter;
- small overlap window on source time;
- DB idempotency absorbs repeated results;
- 429/quota response slows query rather than rotating credentials;
- prioritize highest-converting query packs if quota becomes constrained.

### Failure behavior
- 401/invalid token -> `AUTH_REQUIRED`;
- 429 -> `RATE_LIMITED`;
- schema mismatch -> `DEGRADED`, preserve raw redacted fixture for debugging;
- 5xx/network -> bounded retry.

### Tests
- repeated overlap -> one alert;
- restart -> no high-water loss;
- 429 -> adaptive backoff;
- auth expiry -> no retry storm.

---

## 3. X — GO

### Access path
Official Filtered Stream or current official webhook equivalent if available under the chosen plan.

At research date official X docs describe:
- `/2/tweets/search/stream`;
- rule configuration;
- near-real-time delivery;
- one connection/rule limits according to access tier;
- keep-alive behavior;
- approximate 6–7 second P99 filtered-stream latency.

### Rule quality
Avoid broad single terms. Prefer intent + service combinations:
- `"looking for" developer`
- `"need a" website`
- `(freelancer OR contractor) (website OR app)`
and current official operators/exclusions.

The exact syntax must be generated from current official X rule docs and covered by fixtures.

### Rule reconciliation
1. Build desired rule set from active packs.
2. Validate locally.
3. Fetch remote current rules.
4. Compute add/delete diff.
5. Apply.
6. Persist remote IDs + local config version.
7. Mark source healthy only when reconciled.

### Streaming
- observe keep-alives;
- detect dead socket;
- reconnect with full jitter;
- use official backoff guidance;
- parse matching-rule tags into evidence metadata;
- measure source event timestamp vs receive time.

### Cost control
- record event/read volume;
- dashboard daily/monthly cost estimate when plan pricing supports calculation;
- hard operator budget alert;
- never evade limits with account rotation.

---

## 4. Bluesky — GO

### Access
Use AT Protocol firehose/relay, including `com.atproto.sync.subscribeRepos` semantics as documented by Bluesky.

### Filtering
Decode only needed feed-post collection records as early as possible. Ignore unrelated record types before expensive normalization.

### Cursor/replay
Where protocol supports replay cursor:
- persist last safe cursor;
- reconnect from cursor with a small safety overlap;
- rely on source-event idempotency.

### Jetstream caveat
Current `bluesky-social/jetstream` repository is pre-1.0 and warns about backwards-incompatible on-disk changes. Do **not** self-host it as a mandatory production subsystem in MVP. If a stable hosted Jetstream is used, hide it behind the same `BlueskyStreamAdapter`.

---

## 5. Mastodon — GO, scoped

Use official streaming API over SSE or WebSocket.

Configure explicit instances:
- instance base URL;
- streaming URL discovered/current;
- user token if required by server/API version;
- enabled streams (`public`, `public:local`, hashtag etc.);
- language/source priority.

Do not promise “whole Fediverse” coverage. Federation visibility varies.

Deduplicate identical federated posts observed on multiple configured instances.

---

## 6. Telegram community ingestion — GO when authorized

Only consume chats/messages the configured bot is legitimately allowed to receive.

Store:
- chat ID/title;
- message ID;
- sender ID/name where provided;
- timestamp;
- permalink only if legitimate/derivable;
- edit/delete event relationship if supported.

Separate conceptually:
- **monitored Telegram communities**;
- **JobRadar outbound alert chat**.

Owner allowlist is mandatory for bot admin callbacks.

---

## 7. Discord — GO when authorized

Use official Gateway:
- bot installed in server;
- guild/channel allowlist;
- correct intents;
- current `MESSAGE_CONTENT` privileged-intent rules respected;
- gateway heartbeat/resume;
- reconnect classification;
- message edit handling.

Edits update stored observation. Do not re-alert unless a previously non-HOT post crosses threshold and has no prior immediate alert, or explicit escalation policy says so.

---

## 8. Facebook Android bridge — CONDITIONAL

Server-side component accepts minimized notification metadata from the owner's paired Android app. It is **not** a Facebook API substitute and cannot claim fields the Android notification does not expose.

Server validates:
- device credential;
- timestamp window;
- nonce replay;
- payload hash/signature if used;
- allowed Facebook package;
- body size;
- schema.

See `10_ANDROID_FACEBOOK_BRIDGE.md`.

---

## 9. Reddit — CONDITIONAL

Before enablement:
- dated terms/API review;
- confirm intended use and commercial/personal constraints;
- valid official credentials;
- current rate-limit behavior implemented;
- feature flag defaults OFF.

No fallback scraper if official access is not suitable.

---

## 10. RSS / public web — CONDITIONAL PER SOURCE

Each public source must record:
- source URL;
- publisher/owner;
- `access_basis`;
- terms URL;
- robots review;
- allowed request rate;
- parser version;
- review date.

Crawlee is an extraction library, not permission. RSSHub is an optional source-normalization sidecar, not a way around source terms.

---

## 11. LinkedIn — BLOCKED DEFAULT

Do not build a LinkedIn scraper, browser extension, DOM watcher, or auto-engagement bot without explicit authorized access that satisfies current LinkedIn rules. Keep connector disabled/unsupported in MVP.

---

## 12. TikTok — DEFER

The TikTok Research API is not a general commercial real-time lead-monitoring entitlement. Re-evaluate only if a suitable official commercial discovery API becomes available.

---

## 13. Production connector gate

A source can be enabled only if:
- access basis documented;
- scopes/tokens revocable;
- no secrets in logs;
- parser contract fixtures;
- restart/replay test;
- rate-limit test;
- auth-expiry test;
- health metrics;
- 24h soak;
- runbook entry;
- unique source-event idempotency proven.
