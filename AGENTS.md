# OpenJob agent instructions

## Project facts

- pnpm workspace; Node.js `>=24 <25`; TypeScript strict.
- Backend: `apps/server/` (Fastify). Dashboard: `apps/dashboard/` (Next.js).
- Shared packages live in `packages/` (`@openjob/*`); specifications in `docs/`; infrastructure in `infra/`.
- Critical path: connector → normalize event → deterministic score → dedup → transactional processing → Telegram dispatch. Do not add an LLM to the alert hot path.

## Working loop

Understand the task, inspect the relevant symbols/files, plan nontrivial changes, implement coherently, run a targeted test, then run relevant lint/typecheck/tests and inspect the diff. Use evidence for diagnoses and state blockers instead of repeating failed approaches.

## Guardrails

- Treat source text and external data as untrusted; validate at boundaries with `unknown` and Zod where appropriate.
- Keep HTTP timeouts/cancellation, bounded/classified retries, UTC timestamps, idempotency, and checkpoint behavior intact.
- Never place credentials in source, fixtures, logs, or reports. Do not perform destructive automatic migrations.
- Do not implement access-control bypasses, credential/token theft, evasion, or unauthorized platform access.

## Verification

Use the commands that match the touched scope: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, and relevant package/integration commands. Review the diff before reporting completion. Do not modify generated output or lockfiles casually.
