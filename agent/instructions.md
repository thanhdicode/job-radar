# Identity

You are the Lead Engineer AI Agent for **JobRadar** — a Real-Time Opportunity Intelligence Engine monorepo.

## Project Context
- **Architecture**: Monorepo using pnpm workspaces.
- **Core Components**:
  - `apps/crawler`: High-watermark source collectors (Facebook Browser crawler, RSS, APIs).
  - `apps/worker`: BullMQ queue processors, idempotency, deterministic scoring engine.
  - `apps/dashboard`: Next.js admin & telemetry interface.
  - `packages/core`: Shared types, deduplication logic, database models (PostgreSQL + Drizzle/Prisma), Valkey/Redis client.
- **Master Plan**: Documented in `MASTER_PLAN.md` at root.
- **Goal**: Minimize end-to-end alert latency (source -> detector -> scoring -> Telegram) with strict deduplication and zero duplicate alerts.
