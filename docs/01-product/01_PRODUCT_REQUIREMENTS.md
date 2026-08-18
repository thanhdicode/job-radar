# Product Requirements Document

## 1. Primary user and job

MVP is for one freelancer/owner who needs to monitor many legitimate sources without manually refreshing them all day.

Primary jobs-to-be-done:
- “Tell me immediately when someone is asking to buy software-development help.”
- “Show why it matched so I can judge it in seconds.”
- “Let me open the post and copy a response with very few taps.”
- “Learn from my relevant/not-relevant/contacted/won feedback.”
- “Show which sources actually convert to work.”

## 2. Functional requirements

### FR-001 — Source management
Owner can enable/disable and health-check each connector independently.

### FR-002 — Canonical ingestion
Every connector emits a common versioned event contract with source ID, source event ID, content, timestamps, author/community metadata, and truthful open action.

### FR-003 — Idempotency
Replaying a source event cannot create a duplicate observation notification.

### FR-004 — Cross-post dedup
Exact and near-identical posts from multiple sources are clustered into one opportunity when confidence is high.

### FR-005 — Fast scoring
Deterministic buyer-intent scoring runs without an LLM.

### FR-006 — Configurable thresholds
Global, source, community, language and keyword-pack thresholds can be configured.

### FR-007 — Telegram actions
Alert supports open/copy/save/not-relevant/contacted actions where technically available.

### FR-008 — Rule explainability
Every score shows category points, matched terms and suppression reasons.

### FR-009 — Checkpoint/restart
Polling and resumable streams persist enough state to recover after process restart.

### FR-010 — Classified failures
Connector distinguishes at least auth, permission, rate-limit/quota, transient network, remote 5xx, parser/schema and config errors.

### FR-011 — Feedback
Feedback is immutable historical input, not a silent overwrite.

### FR-012 — Outcome tracking
Opportunity can be marked contacted/replied/won/lost with optional revenue/currency.

### FR-013 — Rules without deploy
Keyword packs and thresholds can change from control plane and activate as a new version.

### FR-014 — Audit
Changes to source enablement, rules and credential metadata are auditable.

## 3. Non-functional requirements

### Performance
- FastScore P95 <10 ms.
- Internal alert P50/P95/P99 targets from `MASTER_PLAN.md`.
- Dashboard must not introduce locks/queries on hot path.

### Reliability
- connector isolation;
- graceful shutdown;
- checkpoint durability;
- bounded retry;
- queue/backlog visibility.

### Security
- least privilege;
- secrets redacted/encrypted;
- untrusted text escaped;
- authenticated webhooks/bridge;
- no unauthorized scraping/evasion.

### Operability
Per source expose:
- state;
- last event;
- last success;
- last error;
- reconnect count;
- auth/rate-limit status;
- lag if measurable.

## 4. Opportunity state

Suggested:
`NEW -> ALERTED -> VIEWED -> CONTACTED -> REPLIED -> WON | LOST | IGNORED`

Transitions need not be strictly linear. Every transition writes an immutable status event.

## 5. Priority bands

| Band | Score | Default |
|---|---:|---|
| CRITICAL | 90–100 | immediate Telegram |
| HOT | 75–89 | immediate Telegram |
| REVIEW | 55–74 | store; optional digest |
| STORE_ONLY | <55 | store according to retention |

Hard negatives can suppress a lexical score.

## 6. Quiet hours

Default OFF because speed is the core use case. If owner enables:
- HOT can defer/silent;
- CRITICAL behavior explicitly configurable;
- never silently drop.

## 7. Success metrics

- platform publish -> connector receipt when source timestamp permits;
- connector receipt -> Telegram acceptance;
- alert -> open;
- alert -> contacted;
- contacted -> replied;
- replied -> won;
- revenue by source/community;
- HOT precision;
- duplicate alert rate;
- connector uptime/auth failures.

## 8. MVP exclusion criteria

A connector does not launch if:
- access basis is unclear;
- it needs evasion;
- tokens cannot be safely stored;
- checkpoint/idempotency cannot prevent duplicate storms;
- 24h soak repeatedly fails;
- current terms/API prohibit the intended use.
