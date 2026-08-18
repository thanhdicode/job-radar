# MASTER PLAN — JobRadar

**Role:** single source of truth  
**Status:** APPROVED  
**Review date:** 2026-08-11  
**Target:** personal production system first, extensible to a small SaaS later without redesigning the core event model.

---

## 1. Vision

JobRadar is a **Real-Time Opportunity Intelligence Engine** for a freelancer. It watches supported sources for posts that express buyer intent such as:

- “cần người làm website”
- “tìm dev làm landing page”
- “ai nhận fix web không”
- “cần tool automation”
- “looking for a developer”
- “need someone to build an app”
- “can someone fix this API integration?”

It normalizes those events into one model, deterministically scores relevance in milliseconds, deduplicates cross-posts, and sends an actionable Telegram alert.

The system is **not** a universal scraper. It must integrate each source through the best authorized mechanism available at implementation time.

### North-star outcome

> A genuine software-development opportunity reaches the owner's Telegram as soon as JobRadar can legitimately observe it, with enough context to decide and act in seconds.

---

## 2. Why this architecture

The true competitive loop is:

`source publishes -> platform exposes/delivers -> JobRadar detects -> JobRadar classifies -> Telegram -> owner opens/copies/replies`

Only the middle part is fully controlled by JobRadar. Therefore every latency report must separate:

1. **Platform delivery latency** — source publication to connector receipt.
2. **Internal alert latency** — connector receipt to Telegram API acceptance.
3. **Human action latency** — phone alert to source engagement.

This prevents misleading claims such as “sub-second Facebook detection” when Facebook itself may delay a push notification.

---

## 3. Product goals

### G1 — Earliest practical detection
- Prefer stream/webhook/push over polling.
- Poll only where an official search API requires it.
- Adapt polling to actual rate-limit/quota behavior.
- Preserve high-water marks with a small overlap window and strong idempotency.

### G2 — High precision
High-priority alerts require buyer-intent evidence plus a service match. Technology words alone never create a HOT alert.

### G3 — Fast action
Telegram should expose:
- source/community;
- author when available;
- post age;
- post content/excerpt;
- score/band;
- matched evidence;
- `OPEN POST` or a truthful source-open action;
- `COPY REPLY`;
- `SAVE`;
- `NOT RELEVANT`;
- `CONTACTED`.

### G4 — Resilience
- source checkpoints survive restarts;
- one source failure never takes down another;
- duplicate source events never produce duplicate alerts;
- retry behavior is bounded/classified;
- auth expiry/rate limits/schema drift are visible.

### G5 — Safe platform behavior
- official APIs and documented streams first;
- no generalized auto-commenting in MVP;
- outbound automation only when a specific official API/use-case permits it and has its own review;
- no technical evasion.

---

## 4. MVP non-goals

Do not build:
- multi-tenant SaaS billing;
- autonomous sales conversations;
- mass unsolicited auto-comments;
- generalized CRM;
- Kubernetes/multi-region;
- Kafka “for scale” without evidence;
- self-hosted LLM;
- a giant social-data lake;
- LinkedIn scraping;
- TikTok commercial research scraping.

---

## 5. Approved stack

### Backend
- **Node.js 24 LTS**, not Node Current.
- **TypeScript strict**.
- **Fastify v5**.
- Fastify JSON Schema and/or Zod at all external boundaries; avoid duplicate schema sources.
- native fetch/Undici where practical.

### Database
- **PostgreSQL 18 stable**.
- migration files in git.
- no destructive auto-migrate-on-start behavior.

### Queue / ephemeral coordination
- **Valkey** as Redis-protocol server.
- **BullMQ** for notification retry, enrichment, maintenance, digests and reprocessing.
- The first-alert hot path must not be split into a chain of queues.

### Telegram
- **grammY**.
- Telegram Bot API webhook mode in production.

### Dashboard
- **Next.js + TypeScript**.
- Control plane only; never required for ingestion/alerting.

### Android
- native **Kotlin**.
- Android `NotificationListenerService` for explicitly granted notification access.
- WorkManager for durable background retry when appropriate.
- Android Keystore for device credentials.

### Observability
- Pino JSON logs.
- Prometheus.
- Grafana.
- OpenTelemetry where it improves debugging without adding hot-path overhead.

### Facebook crawler (Tier B — approved)
- **Python 3.12+** with **Playwright** for browser automation.
- **Camoufox** (Firefox anti-detect) or visible Chrome on Windows VPS for organic fingerprints.
- **FastAPI** for crawler HTTP API.
- **uv** for Python dependency management.
- Residential proxy mandatory; no datacenter IPs.

### Dev/deploy
- pnpm workspace.
- Docker Compose for server components.
- Android Gradle project built separately.

---

## 6. Platform strategy

### Tier A — Production connectors to build first

#### Threads — GO
Use official Threads keyword search:
- `GET https://graph.threads.net/keyword_search`
- `search_type=RECENT`
- `search_mode=KEYWORD|TAG`
- current official permission/scopes checked at implementation time.

Use adaptive polling with overlap and idempotency. Never hardcode a cadence as “safe” without observing current limits.

#### X — GO
Use official Filtered Stream or official webhook alternative if plan supports it.
- persistent connection;
- rule tags linked to keyword packs;
- keep-alive monitoring;
- reconnect with jitter;
- narrow rules to reduce irrelevant/billable reads.

Official docs report near-real-time filtered stream with an approximate 6–7 second P99 platform-side latency; JobRadar's own internal latency is measured separately.

#### Bluesky — GO
Use AT Protocol firehose/relay path. Prefer official firehose or stable hosted abstraction. The newer `bluesky-social/jetstream` repository is currently pre-1.0 and warns about compatibility/on-disk changes; do not self-host it as a hard MVP dependency.

#### Mastodon — GO, scoped
Use official SSE/WebSocket streaming for explicit instances. Do not claim global Fediverse coverage.

#### Telegram communities — GO when authorized
Consume only updates the bot/account is legitimately allowed to receive.

#### Discord — GO when authorized
Use official Gateway in servers where bot is installed. Respect `MESSAGE_CONTENT` privileged-intent requirements.

### Tier B — Conditional

#### Facebook Groups via Android Notification Bridge
Facebook group settings can enable `All Posts` notifications. Android can expose posted notifications to a user-authorized `NotificationListenerService`. This creates a low-risk signal path:

`Facebook -> Android notification -> JobRadar companion -> backend -> Telegram`

But the exact text/full-content/deep-link fields exposed by the Facebook app are not guaranteed. Therefore **FB-0 real-device feasibility spike is mandatory** before this connector is considered production-capable.

Do not assume canonical post URL exists.

#### Reddit
Use official Data API only after a dated review of current Reddit API/developer terms and intended use. Feature flag remains OFF until review passes.

#### RSS/public web
RSSHub/Crawlee are allowed only for individual public sources with documented access basis and crawl limits.

#### YouTube
Optional low-priority polling connector; not core.

#### Facebook Groups via Browser Crawler — GO (Tier B, approved)
Uses Playwright with anti-detection (Camoufox/visible Chrome, stealth scripts, human behavior simulation, residential proxy) to crawl posts from joined groups. The crawler is a Python microservice that communicates with the Node.js server via internal HTTP webhook.

Requirements (non-negotiable):
- residential proxy for all FB traffic;
- cookie warming 7-10 days before active crawling;
- human behavior simulation (delays 8-22s, mouse Bezier curves, typing simulation);
- session management with saved browser state;
- incremental scraping with per-group checkpoints;
- max 30-40 groups per account;
- adaptive crawl interval with backoff on warning signals.

### Tier C — Unsupported/deferred
- LinkedIn unauthorized scraping/browser automation.
- TikTok general commercial real-time research scraping without suitable official entitlement.
- CAPTCHA solving/bypass.
- reverse-engineered undocumented private mobile APIs.
- spammy auto-commenting.

---

## 7. Core architecture

```text
                     SOURCE PLATFORMS
                           |
      +----------+---------+---------+----------+
      |          |                   |          |
    stream     webhook             polling    Android
      |          |                   |        bridge
      +----------+---------+---------+----------+
                           |
                   Connector Adapters
                           |
                  RawOpportunityEvent
                           |
                     validate/normalize
                           |
                    deterministic score
                           |
                  idempotency + dedup
                           |
                transactional persistence
                           |
               alert decision (HOT/CRITICAL)
                           |
                    Telegram request
                           |
                 <hot path completes>
                           |
              +------------+-------------+
              |                          |
        async enrichment           analytics/outcomes
              |                          |
      edit same Telegram msg          dashboard
```

### Critical-path rule

From `connector_received_at` to `telegram_accepted_at`, avoid:
- external LLM;
- dashboard calls;
- remote vector service;
- multiple BullMQ round-trips;
- expensive unindexed DB scans;
- unnecessary third-party calls.

A short DB durability transaction **is allowed and preferred** to preserve notification idempotency.

---

## 8. Canonical event lifecycle

1. Connector receives source event.
2. Stamp `connector_received_at`.
3. Validate platform payload.
4. Convert to canonical `RawOpportunityEvent`.
5. Preserve immutable original text and create normalized/search forms.
6. Compute source-event idempotency key.
7. If source event already exists, do not duplicate alert.
8. Run FastScore.
9. Compute exact and near-duplicate fingerprints.
10. Insert/merge observation + canonical opportunity in PostgreSQL.
11. Insert unique notification intent when threshold is crossed.
12. Commit.
13. Send Telegram immediately.
14. Store Telegram message ID and latency timestamps.
15. Enqueue slow enrichment if enabled.
16. Enrichment may edit the same message; it never delays the first alert.
17. Feedback/outcomes feed analytics and later calibration.

---

## 9. Latency SLO

Required timestamp marks:
- `source_published_at`
- `connector_received_at`
- `normalized_at`
- `fast_scored_at`
- `deduped_at`
- `telegram_request_started_at`
- `telegram_accepted_at`
- `enrichment_started_at`
- `enrichment_completed_at`

### Internal alert target
Measured only from `connector_received_at` to Telegram API acceptance:

- P50 <= **250 ms**
- P95 <= **750 ms**
- P99 <= **2,000 ms**

This excludes platform delivery delay and Telegram client push delay.

### FastScore target
P95 < **10 ms** on ordinary text on reference VPS/runtime.

---

## 10. Reliability / correctness SLO

- accepted events are processed, retried, or visibly failed;
- duplicate Telegram alerts for same source event <0.1% in acceptance testing;
- restart keeps checkpoints;
- no endless retry loops;
- connector auth/rate-limit states visible;
- primary connector failure triggers operator alert.

---

## 11. Precision target

Labeled validation corpus:
- HOT/CRITICAL precision >= **85%** before MVP launch;
- target >= **92%** after real feedback tuning.

Recall is measured, but notification usability takes priority over maximizing noisy recall.

---

## 12. FastScore v1

Category weight contributes **once per category**, regardless of how many synonyms in that category match.

Initial model:

| Category | Max |
|---|---:|
| Buyer intent | 30 |
| Service/skill match | 25 |
| Transaction/contact | 15 |
| Urgency | 10 |
| Budget/commercial | 10 |
| Source/community prior | 5 |
| Freshness | 5 |
| **Total** | **100** |

Bands:
- 90–100 CRITICAL
- 75–89 HOT
- 55–74 REVIEW
- <55 STORE_ONLY

Hard negatives can suppress/cap:
- job seeker/self-promotion;
- tutorials/courses/news;
- irrelevant permanent recruitment in freelance-focused mode;
- spam/scam;
- quoted/reposted content with no buyer intent.

---

## 13. Storage strategy

PostgreSQL is authoritative for:
- configured sources;
- credentials metadata;
- checkpoints;
- observations;
- canonical opportunities;
- score history;
- notification intents/results;
- feedback;
- outcomes;
- audit log.

Valkey is for:
- BullMQ;
- recent dedup cache;
- distributed locks;
- rate-limit buckets;
- config invalidation;
- ephemeral health state.

Valkey must never be the only store for an event/checkpoint whose loss would cause correctness failure.

---

## 14. Security baseline

- no secrets in git/logs/client bundles;
- source tokens encrypted or stored in a secret manager;
- least-privilege scopes;
- dashboard uses secure HTTP-only sessions;
- Telegram callbacks restricted to owner;
- Android device uses revocable per-device credential in Android Keystore;
- all non-local external traffic TLS;
- source text treated as untrusted and escaped;
- no arbitrary server-side URL fetching without SSRF controls.

---

## 15. Target monorepo

```text
job-radar/
├─ AGENTS.md
├─ README.md
├─ package.json
├─ pnpm-workspace.yaml
├─ apps/
│  ├─ api/
│  ├─ telegram-bot/
│  ├─ web/
│  └─ android-companion/
├─ packages/
│  ├─ contracts/
│  ├─ domain/
│  ├─ db/
│  ├─ scoring/
│  ├─ text-normalizer/
│  ├─ dedup/
│  ├─ observability/
│  └─ test-fixtures/
├─ connectors/
│  ├─ synthetic/
│  ├─ threads/
│  ├─ x/
│  ├─ bluesky/
│  ├─ mastodon/
│  ├─ telegram/
│  ├─ discord/
│  ├─ facebook-android/
│  ├─ reddit/
│  └─ rss/
├─ infra/
│  ├─ docker/
│  ├─ prometheus/
│  └─ grafana/
├─ scripts/
└─ docs/
```

Connector modules cannot import each other or UI code.

---

## 16. Phased delivery

### Phase 0 — executable skeleton
- monorepo/tooling;
- config validation;
- PostgreSQL + Valkey;
- migrations;
- canonical contracts;
- SyntheticConnector;
- text normalization;
- FastScore;
- idempotency/dedup;
- Telegram sandbox/test bot;
- feedback callbacks;
- metrics.

**Exit:** replay same synthetic event 100 times concurrently -> one observation, one notification intent; HOT event reaches Telegram; latency gate measured.

### Phase 1 — Threads
- official keyword search;
- query planner;
- adaptive RECENT polling;
- checkpoint/overlap;
- 429/auth handling;
- 24h soak.

### Phase 2 — X + Bluesky
- X rule reconciliation + filtered stream;
- Bluesky firehose;
- reconnect/cursor;
- chaos/disconnect tests.

### Phase 3 — Mastodon + Telegram + Discord communities
Add legitimate community sources and standard metadata.

### Phase 4 — Facebook Android
Run FB-0 first. Continue only if measured capability is useful.

### Phase 5 — Dashboard
Control plane for sources, rules, lead inbox, feedback, health, analytics.

### Phase 6 — Async enrichment
Provider abstraction, structured extraction, cost/timeout controls, Telegram edit.

### Phase 7 — Secondary connectors
Reddit after terms review; approved RSS/public sites; optional YouTube.

---

## 17. Global quality gates

Every phase:
- lint/format;
- TypeScript typecheck;
- unit tests;
- relevant contract/integration tests;
- migration test if schema changed;
- secret scan;
- connector metrics/runbook;
- docs updated.

No swallowed exceptions, disabled failing tests, `any` as escape hatch, unbounded retries, or destructive startup migration.

---

## 18. Production-ready MVP gate

MVP is ready only when:
1. Threads + X + at least one streaming/community source run continuously.
2. Telegram action UX works.
3. internal P95 <=750 ms under acceptance workload.
4. restart/redeploy preserves checkpoints/idempotency.
5. HOT precision >=85%.
6. backup restore test passes.
7. Docker Compose deployment documented.
8. auth/rate-limit/parser failures are visible.
9. Facebook is either measured PASS and enabled, or explicitly disabled/deferred without blocking product.
10. every enabled source has a dated access/compliance basis.

---

## 19. Explicit prohibitions to Codex

Do not add:
- CAPTCHA bypass;
- unauthorized private data collection;
- generalized auto-comment spam;
- undocumented mobile API reverse engineering;
- LLM call before initial alert;
- Kafka/Kubernetes without an approved measured need.

If an integration is not legitimately available, implement a disabled adapter/spec and document the blocker instead of inventing a workaround.

---

## 20. Facebook Browser Crawler Policy

The Facebook browser crawler is approved as a Tier B connector. The following policy governs its operation:

### Anti-detection requirements
- **Browser:** Camoufox (Firefox anti-detect) or visible Chrome on Windows VPS. No headless Chrome (ban within 24-72h).
- **Fingerprint:** Organic WebGL/canvas fingerprints from real GPU. No `--disable-gpu`. Consistent UA, platform, plugins, screen resolution (1366×768 default).
- **Stealth scripts:** Patch `navigator.webdriver`, fake plugins list, consistent UA-CH headers.
- **Human behavior:** Delay 8-22s between actions (non-uniform, mostly 10-14s). Mouse movement via Bezier curves (30 frames @ 60fps). Typing 50-150ms/char with occasional backspace. Scroll patterns: scroll-pause-read-scroll back.

### Proxy requirements
- Residential proxy mandatory for all Facebook traffic. No datacenter IPs.
- Sticky session during login. Rotation allowed between crawl rounds.
- Proxy country must match account locale.

### Account lifecycle
- **Cookie warming:** New accounts must browse 7-10 days (news sites, e-commerce, SaaS) accumulating third-party cookies from 140+ domains before joining groups.
- **Session management:** Save browser state (cookies, localStorage). Re-login when session expires (~30 days). Alert operator on auth failure.
- **Group limits:** Max 30-40 groups per account. Join groups gradually (2-3 per day during warmup).

### Crawl discipline
- **Interval:** Default 15 min between full crawl rounds. Adaptive backoff on warning signals.
- **Per-group delay:** 30-60s between groups in a round.
- **Incremental:** Only fetch posts newer than last checkpoint per group.
- **Dedup:** Content-based dedup using post IDs.

### Monitoring
- Parser error rate > 10% triggers operator alert.
- Auth failure triggers DEGRADED state + operator alert.
- Crawl duration, posts fetched, matches found exported as Prometheus metrics.
