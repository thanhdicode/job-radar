# Environment Variable Contract

Create a real `.env` from `.env.example` with these names and **no secrets**.
Single source of truth: `packages/config/src/config.ts` (`envSchema`) and `.env.example`.

## Core

```env
NODE_ENV=development
APP_VERSION=dev
APP_BASE_URL=http://localhost:3000
APP_TIMEZONE=Asia/Ho_Chi_Minh
ALLOWED_ORIGINS=
LOG_LEVEL=info
```

- `ALLOWED_ORIGINS` — comma-separated extra CORS origins for the API (e.g. dashboard origin).

## PostgreSQL

```env
DATABASE_URL=postgresql://openjob:openjob_dev@127.0.0.1:55432/openjob
DATABASE_POOL_MIN=2
DATABASE_POOL_MAX=20
```

- `DATABASE_URL` — local-dev default connects to `openjob` on host port `55432` (in-container the host is `postgres` and the port is `5432`).

## Valkey / BullMQ

```env
VALKEY_URL=redis://:openjob_dev@127.0.0.1:56379/0
QUEUE_PREFIX=openjob
```

- `VALKEY_URL` — local-dev default connects to host port `56379` (in-container the host is `valkey` and the port is `6379`).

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

- `ALERT_MAX_AGE_SECONDS` — drop alerts older than this (seconds); default 900.
- Without `TELEGRAM_BOT_TOKEN`/`TELEGRAM_ALERT_CHAT_ID` the server uses the
  built-in no-op notifier automatically (no separate flag).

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
THREADS_POLL_BASE_MS=10000
THREADS_POLL_MAX_MS=300000
THREADS_QUERY_OVERLAP_SECONDS=60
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
- `THREADS_POLL_BASE_MS` — base polling interval (ms) for the search loop.
- `THREADS_POLL_MAX_MS` — maximum polling interval (ms) under backoff.
- `THREADS_QUERY_OVERLAP_SECONDS` — overlap window (seconds) shared with lookback to avoid missing posts between rounds.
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
X_RULE_NAMESPACE=openjob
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

## Telegram source

```env
TELEGRAM_SOURCE_ENABLED=false
TELEGRAM_SOURCE_BOT_TOKEN=
TELEGRAM_SOURCE_WEBHOOK_SECRET=
TELEGRAM_SOURCE_WEBHOOK_PATH_SECRET=
TELEGRAM_SOURCE_ALLOWED_CHATS_JSON=[]
TELEGRAM_SOURCE_INCLUDE_GROUPS=true
TELEGRAM_SOURCE_INCLUDE_SUPERGROUPS=true
TELEGRAM_SOURCE_INCLUDE_CHANNELS=true
TELEGRAM_SOURCE_INCLUDE_BOT_MESSAGES=false
TELEGRAM_SOURCE_INCLUDE_EDITED_MESSAGES=false
TELEGRAM_SOURCE_MAX_TEXT_LENGTH=4096
```

- `TELEGRAM_SOURCE_BOT_TOKEN` — separate bot token for inbound community monitoring (may differ from the alert bot).
- `TELEGRAM_SOURCE_ALLOWED_CHATS_JSON` — JSON array of allowed chats; default-deny, only listed chats are monitored.
- `TELEGRAM_SOURCE_INCLUDE_GROUPS` / `_SUPERGROUPS` / `_CHANNELS` — which conversation types to ingest.
- `TELEGRAM_SOURCE_INCLUDE_BOT_MESSAGES` / `_EDITED_MESSAGES` — whether to ingest bot-sent or edited messages.
- `TELEGRAM_SOURCE_MAX_TEXT_LENGTH` — truncate incoming text beyond this length.

## Discord

```env
DISCORD_ENABLED=false
DISCORD_BOT_TOKEN=
DISCORD_ALLOWED_GUILDS_JSON=[]
DISCORD_MESSAGE_CONTENT_INTENT=true
DISCORD_INCLUDE_BOT_MESSAGES=false
DISCORD_INCLUDE_WEBHOOK_MESSAGES=false
DISCORD_INCLUDE_MESSAGE_UPDATES=false
DISCORD_INCLUDE_THREADS=true
DISCORD_GATEWAY_CONNECT_TIMEOUT_MS=30000
DISCORD_GATEWAY_IDLE_TIMEOUT_MS=60000
DISCORD_RECONNECT_MIN_MS=1000
DISCORD_RECONNECT_MAX_MS=300000
DISCORD_MAX_EVENT_BYTES=1048576
DISCORD_MAX_INFLIGHT_MESSAGES=256
```

- `DISCORD_BOT_TOKEN` — bot token for inbound community monitoring via Gateway.
- `DISCORD_ALLOWED_GUILDS_JSON` — JSON array of allowed guilds with optional channel filters; default-deny.
- `DISCORD_MESSAGE_CONTENT_INTENT` — whether the message-content intent is enabled.
- `DISCORD_INCLUDE_BOT_MESSAGES` / `_WEBHOOK_MESSAGES` / `_MESSAGE_UPDATES` / `_THREADS` — which message types to ingest.
- `DISCORD_GATEWAY_CONNECT_TIMEOUT_MS` / `_IDLE_TIMEOUT_MS` — Gateway lifecycle timeouts.
- `DISCORD_RECONNECT_MIN_MS` / `_MAX_MS` — bounded exponential backoff range.
- `DISCORD_MAX_EVENT_BYTES` — maximum allowed Gateway payload size.
- `DISCORD_MAX_INFLIGHT_MESSAGES` — bound on outbound messages in flight.

## Android bridge

```env
ANDROID_BRIDGE_ENABLED=false
ANDROID_BRIDGE_AUTH_TOKEN=
ANDROID_BRIDGE_REQUEST_TIMEOUT_MS=10000
ANDROID_BRIDGE_MAX_BODY_KB=32
ANDROID_BRIDGE_RATE_LIMIT_PER_MIN=60
ANDROID_BRIDGE_PAIRING_TTL_SECONDS=300
ANDROID_BRIDGE_TIMESTAMP_SKEW_SECONDS=120
ANDROID_BRIDGE_FACEBOOK_PACKAGES_JSON=["com.facebook.katana","com.facebook.lite"]
```

- `ANDROID_BRIDGE_AUTH_TOKEN` — internal auth token for the bridge API (separate from per-device credentials).
- `ANDROID_BRIDGE_REQUEST_TIMEOUT_MS` — per-request timeout for bridge calls.
- `ANDROID_BRIDGE_MAX_BODY_KB` — cap on incoming bridge body size.
- `ANDROID_BRIDGE_RATE_LIMIT_PER_MIN` — per-minute request limit.
- `ANDROID_BRIDGE_PAIRING_TTL_SECONDS` — pairing token validity window.
- `ANDROID_BRIDGE_TIMESTAMP_SKEW_SECONDS` — allowed clock skew for bridge timestamps.
- `ANDROID_BRIDGE_FACEBOOK_PACKAGES_JSON` — allowed Facebook package names (default katana + lite).

Per-device credentials are generated securely, not shared through common env.

## Enrichment

```env
ENRICHMENT_ENABLED=false
ENRICHMENT_PROVIDER=disabled
ENRICHMENT_MODEL=gpt-4o-mini
ENRICHMENT_API_KEY=
ENRICHMENT_TIMEOUT_MS=8000
ENRICHMENT_MAX_CONCURRENCY=2
ENRICHMENT_DAILY_COST_LIMIT_USD=0
ENRICHMENT_MONTHLY_COST_LIMIT_USD=0
ENRICHMENT_MAX_REQUESTS_PER_DAY=100
ENRICHMENT_MIN_BAND=HOT
```

- `ENRICHMENT_MODEL` — model id passed to the provider (default `gpt-4o-mini`).
- `ENRICHMENT_DAILY_COST_LIMIT_USD` / `ENRICHMENT_MONTHLY_COST_LIMIT_USD` — cost caps; `0` means no cap.
- `ENRICHMENT_MAX_REQUESTS_PER_DAY` — hard daily request cap.
- `ENRICHMENT_MIN_BAND` — minimum score band eligible for enrichment (`HOT`/`CRITICAL`/`REVIEW`).

Disabled by default.

## RSS/Atom

```env
RSS_ENABLED=false
RSS_FEEDS_JSON=[]
RSS_POLL_INTERVAL_MS=300000
```

- `RSS_FEEDS_JSON` — JSON array of approved public feeds (each `feedId`, `url`, `enabled`, optional `category`/`priority`/`accessBasis`).
- `RSS_POLL_INTERVAL_MS` — default poll cadence when a feed does not override it.

## Facebook browser crawler

```env
FB_BROWSER_ENABLED=false
FB_BROWSER_CRAWLER_BASE_URL=http://localhost:8100
FB_BROWSER_CRAWL_INTERVAL_MS=900000
FB_BROWSER_WEBHOOK_SECRET=            # shared with crawler FB_WEBHOOK_SECRET; openssl rand -hex 32
```

- `FB_BROWSER_CRAWLER_BASE_URL` — base URL of the Playwright crawler sidecar.
- `FB_BROWSER_CRAWL_INTERVAL_MS` — crawl cadence.
- `FB_BROWSER_WEBHOOK_SECRET` — required when `FB_BROWSER_ENABLED=true`; authenticates crawler-to-server POSTs.

## ATS

```env
ATS_ENABLED=false
ATS_COMPANIES_JSON=[]
ATS_POLL_INTERVAL_MS=300000
ATS_REQUEST_TIMEOUT_MS=10000
```

- `ATS_COMPANIES_JSON` — JSON array of companies (each `slug`, `ats` ∈ `greenhouse|lever|ashby`, optional `name`).
- `ATS_POLL_INTERVAL_MS` — poll cadence for ATS career pages.
- `ATS_REQUEST_TIMEOUT_MS` — per-request timeout.

## Job boards

```env
JOBBOARDS_ENABLED=false
JOBBOARDS_SOURCES_JSON=[{"provider":"remotive","enabled":true},{"provider":"remoteok","enabled":true},{"provider":"jobicy","enabled":true},{"provider":"himalayas","enabled":true},{"provider":"themuse","enabled":true},{"provider":"workingnomads","enabled":true},{"provider":"landingjobs","enabled":true},{"provider":"mycareersfuture","enabled":true,"mcfSearch":"developer"},{"provider":"hackernews","enabled":true,"query":"who is hiring OR looking for a developer OR freelance"}]
JOBBOARDS_POLL_INTERVAL_MS=300000
JOBBOARDS_REQUEST_TIMEOUT_MS=15000
```

- `JOBBOARDS_SOURCES_JSON` — JSON array of public, key-free sources (Remotive, RemoteOK, Jobicy, Himalayas, The Muse, Working Nomads, LandingJobs, MyCareersFuture, HackerNews).
- `JOBBOARDS_POLL_INTERVAL_MS` — poll cadence.
- `JOBBOARDS_REQUEST_TIMEOUT_MS` — per-request timeout.

## Reddit

```env
REDDIT_ENABLED=false
REDDIT_CLIENT_ID=
REDDIT_CLIENT_SECRET=
REDDIT_USER_AGENT=platform:openjob:v1.0.0 (by /u/openjob_operator)
REDDIT_SUBREDDITS_JSON=[{"name":"forhire","enabled":true},{"name":"jobbit","enabled":true},{"name":"hiring","enabled":true}]
REDDIT_POLL_INTERVAL_MS=600000
REDDIT_REQUEST_TIMEOUT_MS=15000
```

- `REDDIT_SUBREDDITS_JSON` — JSON array of monitored subreddits; stays OFF until a dated terms review passes.
- `REDDIT_POLL_INTERVAL_MS` — poll cadence.
- `REDDIT_REQUEST_TIMEOUT_MS` — per-request timeout.

## JobSpy sidecar

```env
JOBSPY_ENABLED=false
JOBSPY_SERVICE_URL=http://localhost:8200
JOBSPY_SEARCHES_JSON=[{"term":"freelance developer","sites":["indeed","glassdoor"],"is_remote":true}]
JOBSPY_POLL_INTERVAL_MS=1800000
JOBSPY_REQUEST_TIMEOUT_MS=120000
```

- `JOBSPY_SEARCHES_JSON` — JSON array of searches (each `term`, `sites`, optional `location`/`is_remote`); OFF by default (platform ToS risk, personal use only).
- `JOBSPY_POLL_INTERVAL_MS` — poll cadence (enforced ≥ 15 min).
- `JOBSPY_REQUEST_TIMEOUT_MS` — per-request timeout.

## Retention

```env
RAW_PAYLOAD_RETENTION_DAYS=7
OPPORTUNITY_RETENTION_DAYS=180
AUDIT_RETENTION_DAYS=365
DEDUP_MERGE_WINDOW_DAYS=30
```

- `DEDUP_MERGE_WINDOW_DAYS` — cross-source dedup merge window; the same canonical job seen within this many days collapses to one opportunity/lead.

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
