# Connectors

## Available Connectors

| Connector | Type | Status |
|-----------|------|--------|
| threads | Polling | ✅ |
| x | Stream (Filtered Stream) | ✅ |
| bluesky | Stream (Jetstream) | ✅ |
| mastodon | Stream (SSE) | ✅ |
| telegram-source | Webhook | ✅ |
| discord | WebSocket | ✅ |
| facebook-browser | Webhook (from Python) | ✅ |
| android-bridge | HTTP | ✅ |
| rss | Polling | ✅ |
| ats | Polling (ATS APIs) | ✅ |
| synthetic | HTTP (dev) | ✅ |

## Lifecycle

**Start** → validate config → init client → load checkpoint → run
**Stop** → graceful shutdown → save checkpoint

## Adding a Connector

1. Create `apps/server/src/modules/connectors/<name>/`
2. Add config to `packages/config/src/config.ts`
3. Implement connector + runtime factory
4. Register in `apps/server/src/server.ts`
5. Add tests

## ATS Connector

Polls public JSON APIs for Greenhouse, Lever, Ashby, Workday, SmartRecruiters — no API keys needed.

```bash
ATS_ENABLED=true
ATS_COMPANIES_JSON=[{"slug":"stripe","ats":"greenhouse"},{"slug":"netflix","ats":"lever"}]
ATS_POLL_INTERVAL_MS=300000
ATS_REQUEST_TIMEOUT_MS=10000
```

Endpoints:
- Greenhouse: `https://boards-api.greenhouse.io/v1/boards/{slug}/jobs`
- Lever: `https://api.lever.co/v0/postings/{slug}?mode=json`
- Ashby: `https://api.ashbyhq.com/posting-api/job-board/{slug}?includeCompensation=true`

## Config Reference

### Threads
`THREADS_ENABLED`, `THREADS_APP_ID`, `THREADS_APP_SECRET`, `THREADS_ACCESS_TOKEN`, `THREADS_SEARCH_INTERVAL_MS` (60000), `THREADS_MAX_CONCURRENT_QUERIES` (2)

### X
`X_ENABLED`, `X_BEARER_TOKEN`, `X_STREAM_CONNECT_TIMEOUT_MS` (30000), `X_STREAM_IDLE_TIMEOUT_MS` (60000), `X_RECONNECT_MIN_MS` (1000), `X_RECONNECT_MAX_MS` (300000), `X_MAX_ACTIVE_RULES` (1000), `X_DAILY_POST_READ_SOFT_LIMIT` (5000), `X_COST_GUARD_ENABLED` (true)

### Bluesky
`BLUESKY_ENABLED`, `BLUESKY_JETSTREAM_URLS`, `BLUESKY_RECONNECT_MIN_MS` (1000), `BLUESKY_IDLE_TIMEOUT_MS` (60000), `BLUESKY_MAX_EVENT_BYTES` (1048576)

### Discord
`DISCORD_ENABLED`, `DISCORD_BOT_TOKEN`, `DISCORD_ALLOWED_GUILDS_JSON`, `DISCORD_GATEWAY_IDLE_TIMEOUT_MS` (60000), `DISCORD_MESSAGE_CONTENT_INTENT` (false)

### Android Bridge
`ANDROID_BRIDGE_ENABLED`, `ANDROID_BRIDGE_AUTH_TOKEN`, `ANDROID_BRIDGE_RATE_LIMIT_PER_MIN` (60), `ANDROID_BRIDGE_PAIRING_TTL_SECONDS` (300)

### ATS
`ATS_ENABLED`, `ATS_COMPANIES_JSON`, `ATS_POLL_INTERVAL_MS` (300000), `ATS_REQUEST_TIMEOUT_MS` (10000)
