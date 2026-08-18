# Observability, SLOs and Runbooks

## 1. Logging

JSON logs include when applicable:
- timestamp;
- level;
- service/process;
- app version;
- request/trace ID;
- source ID/type;
- opportunity ID;
- safe hashed source-event identifier;
- error code;
- duration.

Never log secrets or full authorization headers.

## 2. Connector metrics

Counters/gauges:
- `jobradar_connector_events_received_total`
- `jobradar_connector_events_valid_total`
- `jobradar_connector_parse_errors_total`
- `jobradar_connector_reconnects_total`
- `jobradar_connector_rate_limited_total`
- `jobradar_connector_auth_errors_total`
- `jobradar_connector_last_event_timestamp_seconds`
- `jobradar_connector_lag_seconds` where measurable
- connector health state gauge.

## 3. Hot-path metrics

Histograms:
- normalization duration;
- FastScore duration;
- DB/dedup transaction;
- Telegram HTTP duration;
- connector-received -> Telegram-accepted total.

Counters:
- opportunities per band;
- suppressions per reason;
- source duplicates;
- near merges;
- Telegram sends/failures/retries.

## 4. Queue metrics

- waiting;
- active;
- failed;
- oldest age;
- throughput;
- retries;
- enrichment duration/cost if available.

## 5. Product metrics

- alert feedback relevant/not;
- contacted;
- client replied;
- won/lost;
- precision estimate;
- conversion per source/community;
- time-to-contact when recorded.

## 6. Operational alerts

### Critical
- Postgres unavailable >2 min;
- Telegram cannot send while HOT notifications pending >5 min;
- all primary connectors down;
- primary token invalid/expired.

### Warning
- P95 internal alert > target for 10 min;
- queue oldest age above threshold;
- repeated parser/schema error;
- one connector unexpectedly silent;
- disk >80%;
- backup fails;
- Android device heartbeat absent.

“Unexpectedly silent” must be source-aware; a naturally quiet group should not trigger noise.

## 7. Runbook — Threads 429/quota

1. inspect response headers/metadata;
2. increase adaptive interval;
3. prioritize high-value query packs;
4. show degraded coverage;
5. do not rotate accounts to evade;
6. confirm recovery before returning RUNNING.

## 8. Runbook — X stream disconnect

1. inspect last keepalive/event;
2. classify HTTP/network/auth;
3. obey reset/backoff;
4. confirm remote rules vs desired config;
5. reconnect source process only;
6. verify new events and reconnect counter.

## 9. Runbook — Telegram failure

1. verify token validity without logging token;
2. verify chat permission;
3. inspect Telegram HTTP response;
4. honor Retry-After;
5. inspect `notify-retry`;
6. mark stale alerts DELAYED/EXPIRED according to policy.

## 10. Runbook — Facebook bridge silent

1. device last heartbeat;
2. Notification Access still granted;
3. Facebook package/version still matches allowlist/tested setup;
4. local pending uploads;
5. network/battery;
6. controlled group notification test;
7. never broaden capture to unrelated notification packages as a “fix”.

## 11. Backup/restore runbook

At least quarterly:
1. restore newest Postgres backup to isolated instance;
2. apply/check migrations;
3. run integrity checks;
4. run app with outbound notifications disabled;
5. inject synthetic event;
6. record success + restore duration.

## 12. SLO dashboard

Per connector:
- state;
- last event;
- auth/quota;
- source/platform lag;
- internal P50/P95/P99;
- Telegram success;
- incident count.

Never combine platform lag and internal latency into one flattering metric.
