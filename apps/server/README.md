# apps/server

Primary Node.js/Fastify modular-monolith runtime.

Phase 0 owns:
- configuration/bootstrap;
- synthetic connector;
- ingestion hot path;
- normalization + FastScore orchestration;
- idempotency/dedup transaction boundary;
- Telegram alert webhook/callback handling;
- Android bridge HTTP boundary (only when Phase 4 starts);
- source connector lifecycle/health;
- BullMQ workers for **non-hot-path** retry/enrichment/maintenance jobs.

Do not split connectors into network microservices unless a later ADR proves the need.
