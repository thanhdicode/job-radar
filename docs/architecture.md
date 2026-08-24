# Architecture

OpenJob is a **Real-Time Opportunity Intelligence Engine** built with event-driven architecture, deterministic scoring, and transactional guarantees.

---

## System Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                        SOURCE PLATFORMS                              │
│  Threads │ X/Twitter │ Bluesky │ Mastodon │ Discord │ Telegram     │
│  Facebook (Android + Browser) │ RSS/Atom │ YouTube │ ATS APIs      │
└───────────────────────────────┬─────────────────────────────────────┘
                                │
                    ┌───────────┼───────────┐
                    │    CONNECTOR ADAPTERS   │
                    │  (per-platform runtime) │
                    └───────────┬───────────┘
                                │
                    ┌───────────┼───────────┐
                    │     INGESTION PIPELINE   │
                    │  validate → normalize    │
                    │  → score → dedup         │
                    └───────────┬───────────┘
                                │
                    ┌───────────┼───────────┐
                    │   TRANSACTION LAYER     │
                    │  PostgreSQL (idempotent)│
                    │  Valkey (coordination)  │
                    └───────────┬───────────┘
                                │
              ┌─────────────────┼─────────────────┐
              │                 │                 │
     ┌────────┼────────┐ ┌──────┼──────┐  ┌───────┼───────┐
     │  Telegram       │ │ Dashboard │  │ Enrichment     │
     │  (hot path)     │ │ (control) │  │ (async, LLM)   │
     └─────────────────┘ └──────────┘  └────────────────┘
```

---

## Critical Path

**Hot path SLO:** P50 ≤ 250ms, P95 ≤ 750ms, P99 ≤ 2,000ms from connector receipt to Telegram API acceptance.

**Hot path NEVER includes:**
- External LLM calls
- Dashboard queries
- Multiple queue round-trips
- Unindexed DB scans

**Hot path MAY include:**
- Single PostgreSQL transaction (idempotency)
- In-memory scoring (< 10ms)
- In-memory dedup (< 5ms)

---

## Core Components

### 1. Connector Adapters (`apps/server/src/modules/connectors/`)

| Connector | Type | Auth |
|-----------|------|------|
| `threads` | Polling | Threads API token |
| `x` | Stream | X Bearer Token |
| `bluesky` | Stream | None (public Jetstream) |
| `mastodon` | Stream | Per-instance token |
| `telegram-source` | Webhook | Bot token |
| `discord` | WebSocket | Bot token |
| `facebook-browser` | Webhook | FB session + proxy |
| `android-bridge` | HTTP | Companion pairing |
| `rss` | Polling | None |
| `synthetic` | HTTP | None |

All produce `RawOpportunityEvent`.

### 2. Scoring Engine (FastScore)

`packages/core/src/scoring.ts` — deterministic, P95 < 10ms.

| Category | Weight |
|----------|--------|
| BUYER_INTENT | 30 |
| SERVICE_MATCH | 25 |
| TRANSACTION_CONTACT | 10 |
| URGENCY | 10 |
| BUDGET_COMMERCIAL | 10 |
| SOURCE_PRIOR | 10 |
| FRESHNESS | 5 |

Bands: CRITICAL (90+), HOT (75+), REVIEW (55+), STORE_ONLY (< 55 or suppressed).

### 3. Dedup Engine

`packages/core/src/dedup.ts` — SHA-256 exact + Simhash near-dup.

### 4. Process Pipeline

`processOpportunity()` → validate → normalize → score → dedup → DB tx → Telegram → metrics.

---

## Data Model

```
observations (UUID PK, source_id, source_event_id, text_* , author_*, score_*, dedup_fingerprint, timestamps)
notifications (UNIQUE (opportunity_id, channel, generation); status PENDING|SENDING|SENT|FAILED|EXPIRED; external_chat_id, external_message_id, attempt_count, last_error_*)
enrichment_results (UUID PK, opportunity_id FK, provider, result, cost, processing_time_ms)
scoring_feedback (UUID PK, observation_id FK, band, user_action, source)  -- NEW in v1.2.0
source_prior (source_id PK, total_observations, total_converted, conversion_rate)  -- NEW in v1.2.0
```

---

## Security

- Zod strict at all boundaries
- Pino log redaction via SECRET_ENV_NAMES
- SSRF controls per connector
- Android Keystore for credentials
- Web Crypto password hashing for dashboard

---

## Failure Modes

| Failure | Mitigation |
|---------|------------|
| Connector crash | Per-connector isolation |
| DB unavailable | Checkpoint survives restart |
| Valkey down | Enrichment degrades; hot path OK |
| Telegram rate limit | Bounded retries with jitter |
