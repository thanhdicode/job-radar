# Architecture Decision Records

## ADR-001 — Modular monolith first
**Decision:** one domain/codebase, connector processes isolated when useful.  
**Reason:** personal workload needs reliability and low ops complexity, not distributed business services.  
**Revisit:** independent scaling/deployment becomes measurable.

## ADR-002 — Node.js 24 LTS
**Decision:** production on Node 24 LTS rather than current Node 26.  
**Reason:** official Node guidance recommends production apps use LTS; 24 is LTS at 2026-08-11.

## ADR-003 — TypeScript + Fastify v5
**Decision:** TS strict and Fastify v5.  
**Reason:** lean HTTP/webhook stack with strong schema ecosystem and shared language across connectors/Telegram.

## ADR-004 — PostgreSQL 18 authoritative
**Decision:** checkpoints/idempotency/opportunities/notifications stored durably in Postgres.  
**Reason:** transactional correctness and simple operations. PostgreSQL 18 is current stable; PostgreSQL 19 is beta at review date.

## ADR-005 — Valkey + BullMQ
**Decision:** Valkey for Redis protocol and BullMQ for background work.  
**Constraint:** hot alert is not a queue chain.

## ADR-006 — Deterministic first alert
**Decision:** no external LLM before initial Telegram send.  
**Reason:** latency, cost, uptime and explainability.

## ADR-007 — Category-once scoring
**Decision:** category weight added at most once even if multiple terms in category match.  
**Reason:** prevents synonym/keyphrase stuffing and preserves 100-point semantics.

## ADR-008 — Telegram is action UI
**Decision:** phone workflow in Telegram, dashboard for configuration/analysis.  
**Reason:** lower action latency.

## ADR-009 — Human-in-loop engagement
**Decision:** OPEN + COPY response in MVP; no generalized auto-comment.  
**Reason:** safety, account stability, platform compliance, quality.

## ADR-010 — Facebook Android spike
**Decision:** no Facebook DOM crawler. Test Android notifications on real device.  
**Reason:** notification path uses user-delivered OS signal but full text/link is unknown.  
**Exit:** measured PASS/ALERT_ONLY/FAIL.

## ADR-011 — Bluesky firehose over self-hosted new Jetstream
**Decision:** official firehose/stable hosted abstraction first.  
**Reason:** current `bluesky-social/jetstream` repository states pre-1.0 and backwards-incompatible storage changes.

## ADR-012 — LinkedIn unsupported default
**Decision:** no unauthorized LinkedIn scraper/automation.  
**Reason:** current LinkedIn agreement/crawling terms prohibit it.

## ADR-013 — Conditional Crawlee/RSSHub
**Decision:** only per-source approved public access.  
**Reason:** library capability does not create permission.

## ADR-014 — At-least-once + idempotency
**Decision:** external retries allowed, DB unique keys prevent duplicate business effects.  
**Reason:** end-to-end exactly-once across networks is unrealistic.

## ADR-015 — Single VPS / Compose first
**Decision:** no Kubernetes.  
**Reason:** operational simplicity and ample MVP capacity.

## ADR-016 — PostgreSQL before Telegram send
**Decision:** create durable notification intent in a short transaction before outbound Telegram.  
**Reason:** prevents replay/restart duplicate storms while keeping latency within target.

## ADR-017 — Separate relevance from freshness
**Decision:** store relevance and freshness separately, combine for opportunity score.  
**Reason:** model quality should not look worse/better solely because a post is older.
