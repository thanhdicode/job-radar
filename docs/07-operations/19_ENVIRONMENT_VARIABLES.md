# Environment Variable Contract

Create a real `.env.example` during Phase 0 with these names and **no secrets**.

## Core

```env
NODE_ENV=development
APP_VERSION=dev
APP_BASE_URL=http://localhost:3000
APP_TIMEZONE=Asia/Ho_Chi_Minh
LOG_LEVEL=info
```

## PostgreSQL

```env
DATABASE_URL=postgresql://jobradar:CHANGE_ME@postgres:5432/jobradar
DATABASE_POOL_MIN=2
DATABASE_POOL_MAX=20
```

## Valkey / BullMQ

```env
VALKEY_URL=redis://:CHANGE_ME@valkey:6379/0
QUEUE_PREFIX=jobradar
```

## Owner/dashboard

```env
SESSION_SECRET=CHANGE_ME
ADMIN_EMAIL=
ADMIN_PASSWORD_BOOTSTRAP=
```

Bootstrap credential is first-run only and should be rotated/removed.

## Telegram

```env
TELEGRAM_BOT_TOKEN=
TELEGRAM_ALERT_CHAT_ID=
TELEGRAM_OWNER_USER_ID=
TELEGRAM_WEBHOOK_SECRET=
TELEGRAM_WEBHOOK_PATH_SECRET=
ALERT_MAX_AGE_SECONDS=900
```

## Threads

```env
THREADS_ENABLED=false
THREADS_APP_ID=
THREADS_APP_SECRET=
THREADS_ACCESS_TOKEN=
THREADS_API_BASE_URL=https://graph.threads.net
THREADS_API_VERSION=v1.0
THREADS_SEARCH_INTERVAL_MS=60000
THREADS_SEARCH_LIMIT=25
THREADS_MAX_CONCURRENT_QUERIES=2
THREADS_REQUEST_TIMEOUT_MS=10000
THREADS_QUERY_LOOKBACK_SECONDS=300
THREADS_MAX_RETRIES=4
```

- `THREADS_ENABLED` — master switch; when `false` the server starts without Threads credentials.
- `THREADS_ACCESS_TOKEN` — required when enabled; must have `threads_basic` and `threads_keyword_search` permissions.
- `THREADS_API_BASE_URL` / `THREADS_API_VERSION` — official graph base URL and version (kept configurable for testing).
- `THREADS_SEARCH_INTERVAL_MS` — minimum milliseconds between full query-set rounds; enforced per-round to respect rate limits.
- `THREADS_SEARCH_LIMIT` — `limit` per `/keyword_search` call (1–100).
- `THREADS_MAX_CONCURRENT_QUERIES` — bounded concurrency across the Vietnamese and English query packs.
- `THREADS_REQUEST_TIMEOUT_MS` — external HTTP call timeout.
- `THREADS_QUERY_LOOKBACK_SECONDS` — overlap/lookback window for `since` when no checkpoint exists.
- `THREADS_MAX_RETRIES` — bounded retries for transient errors; auth failures and 429s use classified paths without retry storms.

`THREADS_APP_ID`/`THREADS_APP_SECRET` are reserved for future token-refresh flows and are not required for the keyword-search connector in Phase 1.

## X

```env
X_ENABLED=false
X_BEARER_TOKEN=
X_API_BASE_URL=https://api.x.com
X_STREAM_CONNECT_TIMEOUT_MS=30000
X_STREAM_IDLE_TIMEOUT_MS=60000
X_STREAM_MAX_EVENT_BYTES=1048576
X_RECONNECT_MIN_MS=1000
X_RECONNECT_MAX_MS=300000
X_RULE_RECONCILE_ON_START=true
X_RULE_NAMESPACE=jobradar
X_MAX_ACTIVE_RULES=1000
X_MAX_RULE_LENGTH=1024
X_DAILY_POST_READ_SOFT_LIMIT=5000
X_DAILY_POST_READ_HARD_LIMIT=10000
X_MONTHLY_POST_READ_SOFT_LIMIT=50000
X_MONTHLY_POST_READ_HARD_LIMIT=100000
X_COST_GUARD_ENABLED=true
X_INCLUDE_REPLIES=true
X_INCLUDE_RETWEETS=false
X_LANGUAGE_MODE=hint
```

- `X_ENABLED` — master switch; when `false` the server starts without X credentials.
- `X_BEARER_TOKEN` — required only when enabled; sent only in the `Authorization` header.
- `X_API_BASE_URL` — official X API base URL. Must be HTTPS.
- `X_STREAM_*` — filtered-stream connection, idle watchdog, and bounded event size.
- `X_RECONNECT_*` — bounded exponential backoff range.
- `X_RULE_RECONCILE_ON_START` — fetches active filtered-stream rules and performs a minimal managed-rule diff on startup.
- `X_RULE_NAMESPACE` — safe tag prefix; only remote rules with this prefix are managed.
- `X_MAX_ACTIVE_RULES` / `X_MAX_RULE_LENGTH` — current platform access constraints. Official X docs checked 2026-08-12 list 1 connection, 1000 filtered-stream rules, 1024 characters per rule, and 250 Posts/sec.
- `X_DAILY_*` / `X_MONTHLY_*` — local estimated delivered-Post soft/hard usage guards. Soft degrades health; hard disconnects and suppresses reconnect.
- `X_INCLUDE_RETWEETS` — default false; rules add `-is:retweet`.
- `X_INCLUDE_REPLIES` — default true because hiring requests can appear in replies.
- `X_LANGUAGE_MODE` — `hint` adds English `lang:en` but avoids strict Vietnamese language filtering by default to reduce recall loss.

## Bluesky

```env
BLUESKY_ENABLED=false
BLUESKY_JETSTREAM_URLS=wss://jetstream.bsky.app/subscribe
BLUESKY_RECONNECT_MIN_MS=1000
BLUESKY_RECONNECT_MAX_MS=300000
BLUESKY_IDLE_TIMEOUT_MS=60000
BLUESKY_CONNECT_TIMEOUT_MS=30000
BLUESKY_CURSOR_OVERLAP_US=1000000
BLUESKY_MAX_EVENT_BYTES=1048576
```

- `BLUESKY_ENABLED` — master switch.
- `BLUESKY_JETSTREAM_URLS` — comma-separated list of public Jetstream endpoints; active-passive failover rotates on repeated failures.
- `BLUESKY_RECONNECT_MIN_MS` / `BLUESKY_RECONNECT_MAX_MS` — bounded exponential backoff range.
- `BLUESKY_IDLE_TIMEOUT_MS` — reconnect if no event/keep-alive arrives in this window.
- `BLUESKY_CONNECT_TIMEOUT_MS` — WebSocket open timeout.
- `BLUESKY_CURSOR_OVERLAP_US` — safety overlap subtracted from the last cursor on resume.
- `BLUESKY_MAX_EVENT_BYTES` — maximum allowed JSON frame size; oversized frames are dropped.

Endpoint must be an official/stable configured service.

## Mastodon

```env
MASTODON_ENABLED=false
MASTODON_INSTANCES_JSON=[]
MASTODON_CONNECT_TIMEOUT_MS=30000
MASTODON_IDLE_TIMEOUT_MS=60000
MASTODON_RECONNECT_MIN_MS=1000
MASTODON_RECONNECT_MAX_MS=300000
MASTODON_MAX_EVENT_BYTES=1048576
MASTODON_INCLUDE_REBLOGS=false
```

- `MASTODON_ENABLED` — master switch.
- `MASTODON_INSTANCES_JSON` — JSON array of monitored instances. Each object contains `id`, `baseUrl`, `accessToken`, and optional `streams` (default `["public"]`). Tokens inside this JSON are redacted from logs.
- `MASTODON_CONNECT_TIMEOUT_MS` / `MASTODON_IDLE_TIMEOUT_MS` / `MASTODON_RECONNECT_*_MS` — SSE lifecycle tuning.
- `MASTODON_MAX_EVENT_BYTES` — maximum allowed SSE payload size.
- `MASTODON_INCLUDE_REBLOGS` — whether to map the original status for reblogs (default `false`).

## Discord

```env
DISCORD_BOT_TOKEN=
DISCORD_ALLOWED_GUILD_IDS=
DISCORD_ALLOWED_CHANNEL_IDS=
```

## Android bridge

```env
ANDROID_BRIDGE_ENABLED=false
ANDROID_BRIDGE_NONCE_TTL_SECONDS=300
ANDROID_BRIDGE_MAX_BODY_KB=32
ANDROID_DEVICE_HEARTBEAT_WARN_SECONDS=900
```

Per-device credentials are generated securely, not shared through common env.

## Enrichment

```env
ENRICHMENT_ENABLED=false
ENRICHMENT_PROVIDER=disabled
ENRICHMENT_MODEL=
ENRICHMENT_API_KEY=
ENRICHMENT_TIMEOUT_MS=8000
ENRICHMENT_MAX_CONCURRENCY=2
ENRICHMENT_DAILY_COST_LIMIT_USD=0
```

Disabled by default.

## Retention

```env
RAW_PAYLOAD_RETENTION_DAYS=7
OPPORTUNITY_RETENTION_DAYS=180
AUDIT_RETENTION_DAYS=365
```

## Observability

```env
METRICS_ENABLED=true
METRICS_PORT=9464
OTEL_ENABLED=false
OTEL_EXPORTER_OTLP_ENDPOINT=
```

## Validation

- parse booleans/numbers explicitly;
- production rejects placeholder secrets;
- missing credential for a disabled connector must not crash unrelated services;
- enabled connector with missing credential fails safe;
- redact config in logs/diagnostic routes.
