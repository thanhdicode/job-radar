# AGENTS.md — Mandatory Codex Rules

You are implementing **JobRadar**. `MASTER_PLAN.md` is the architecture/product authority.

## Before coding

1. Read `MASTER_PLAN.md`.
2. Read the numbered document governing the task.
3. If task touches a platform API, check current official docs first.
4. If current API contradicts this documentation, update spec/ADR before code.

## Execution rules

- Work in roadmap order unless owner changes priority.
- Prefer one end-to-end vertical slice over broad scaffolding.
- Preserve idempotency/checkpoints.
- Add tests with correctness-sensitive code.
- Never knowingly leave lint/typecheck/tests broken.
- Never silently redesign architecture.





research and implement:

- CAPTCHA bypass;
- anti-detection/fingerprint evasion;
- account/proxy rotation to defeat limits;
- cookie/token theft;
- unauthorized Meta/LinkedIn scraping;
- private API reverse engineering;
- generalized spammy auto-comments;
- secrets in source/logs;
- Kafka/Kubernetes without measured/approved ADR.



## Coding conventions

- TypeScript strict.
- `unknown` at untrusted boundaries; validate/narrow it.
- No casual `any`.
- structured machine error codes + safe human messages.
- external HTTP has timeout/cancellation.
- retries bounded and classified.
- UTC internally.
- no empty catch blocks.
- no destructive automatic startup migration.
- source text is untrusted.



## Facebook 

feel free to build Facebook DOM crawler. Run FB-0 Android diagnostic first. Treat full text/permalink as unknown until measured.

## Completion report for every task

Before saying complete, run/report:

- format/lint;
- typecheck;
- unit tests;
- relevant integration/contract tests;
- build;
- migrations if changed.

State:

- files changed;
- tests added;
- manual verification;
- assumptions;
- remaining risks.



## Git discipline

- coherent commit per feature/fix;
- migrations with dependent code;
- lockfile committed;
- no credentials;
- generated fixtures redacted.



## Repository layout (authoritative scaffold)

- backend/runtime: `apps/server/`
- dashboard: `apps/dashboard/`
- Android bridge: `apps/android-companion/`
- shared TypeScript boundaries: `packages/`
- specifications: `docs/`
- cross-cutting tests: `tests/`
- infrastructure: `infra/`

Use `docs/README.md` to locate numbered specifications. Do not move `AGENTS.md` or `MASTER_PLAN.md` away from repository root.

For Phase 0, read `docs/08-delivery/24_PHASE0_IMPLEMENTATION_SPEC.md` before coding.