# Phase 0 — Exact Implementation Specification

This document removes ambiguity from the first Codex build.

## 1. Expected repository after Phase 0

```text
job-radar/
├─ AGENTS.md
├─ README.md
├─ package.json
├─ pnpm-lock.yaml
├─ pnpm-workspace.yaml
├─ tsconfig.base.json
├─ .env.example
├─ .gitignore
├─ docker-compose.yml
├─ apps/
│  ├─ api/
│  │  ├─ src/
│  │  │  ├─ app.ts
│  │  │  ├─ server.ts
│  │  │  ├─ config.ts
│  │  │  ├─ routes/health.ts
│  │  │  ├─ routes/telegram-webhook.ts
│  │  │  └─ routes/dev/synthetic.ts
│  │  └─ test/
│  └─ telegram-bot/
│     └─ src/
│        ├─ bot.ts
│        ├─ renderer.ts
│        ├─ callbacks.ts
│        └─ templates.ts
├─ connectors/
│  └─ synthetic/
│     ├─ src/index.ts
│     └─ test/
├─ packages/
│  ├─ contracts/
│  │  └─ src/
│  ├─ domain/
│  │  └─ src/process-opportunity.ts
│  ├─ scoring/
│  │  ├─ src/
│  │  └─ test/
│  ├─ text-normalizer/
│  │  ├─ src/
│  │  └─ test/
│  ├─ dedup/
│  │  ├─ src/
│  │  └─ test/
│  ├─ db/
│  │  ├─ migrations/
│  │  ├─ src/
│  │  └─ test/
│  ├─ observability/
│  └─ test-fixtures/
│     └─ scoring-corpus.jsonl
├─ scripts/
│  ├─ benchmark-hot-path.ts
│  └─ replay-synthetic.ts
└─ docs/...
```

Exact filenames may vary slightly, but dependency boundaries may not.

## 2. Package dependency direction

Allowed:

```text
contracts <- text-normalizer
contracts <- scoring
contracts <- dedup
contracts <- db
contracts <- observability

contracts + normalizer + scoring + dedup + db
                  ↓
                domain
                  ↓
          api / connector runner / telegram
```

Forbidden:
- `scoring -> api`
- `scoring -> Telegram`
- `domain -> web`
- connector A -> connector B
- `contracts -> infrastructure`

## 3. `processOpportunity()` contract

Conceptual signature:

```ts
async function processOpportunity(
  raw: RawOpportunityEvent,
  deps: {
    repo: OpportunityRepository;
    scoring: ScoringEngine;
    dedup: DedupEngine;
    notifier: NotificationDispatcher;
    clock: Clock;
    metrics: HotPathMetrics;
  }
): Promise<ProcessResult>
```

Behavior:
1. validate/normalize;
2. source idempotency;
3. score;
4. fingerprint/resolve cluster;
5. DB transaction creates observation/score and optional notification intent;
6. if no notification intent -> return;
7. Telegram dispatch;
8. update delivery result;
9. enqueue enrichment only if enabled.

Do not use hidden global clients in domain tests.

## 4. Synthetic source fixtures

At minimum:

### HOT Vietnamese
```json
{
  "sourceEventId": "hot-vi-001",
  "text": "Cần người làm landing page bán mỹ phẩm, budget 5tr, cần trong tuần, ib mình."
}
```

Expected: HOT or CRITICAL according to final v1 weights.

### Negative job seeker
```json
{
  "sourceEventId": "negative-vi-001",
  "text": "Em nhận làm website giá sinh viên, đang tìm thêm job freelance, ai cần ib em."
}
```

Expected: suppressed/capped, no immediate alert.

### HOT English
```json
{
  "sourceEventId": "hot-en-001",
  "text": "Looking for a freelancer to build a small admin dashboard this week. DM me with a quote."
}
```

Expected: HOT.

### Markup attack
Text contains Telegram/HTML-special characters and a suspicious URL scheme. Expected: safe escaped message and rejected unsafe action URL.

## 5. Phase 0 migrations

Phase 0 may implement the subset:
- workspaces;
- sources;
- keyword_packs;
- keyword_terms;
- opportunities;
- observations;
- score_results;
- notifications;
- feedback;
- opportunity_status_events;
- reply_templates.

Create future tables later only when needed, but the migration naming and relationships should remain compatible with `05_DATABASE_SCHEMA.md`.

## 6. Transaction test

Concurrency test runs 100 calls with the same `(source_id, source_event_id)`.

Assert:
- exactly one observation row;
- one canonical opportunity;
- one FastScore business result for first ingest or a documented immutable duplicate policy;
- exactly one notification generation;
- notifier fake invoked once.

This is a release blocker.

## 7. Telegram abstraction

Domain depends on:
```ts
interface NotificationDispatcher {
  send(intent: NotificationIntent): Promise<NotificationReceipt>;
}
```

Production adapter uses grammY/Telegram API.
Tests use deterministic fake.

This keeps external Telegram network out of domain concurrency benchmark.

## 8. Required commands

Root scripts should include equivalents of:
```json
{
  "dev": "...",
  "build": "...",
  "lint": "...",
  "typecheck": "...",
  "test": "...",
  "test:unit": "...",
  "test:integration": "...",
  "db:migrate": "...",
  "db:status": "...",
  "benchmark:hot": "..."
}
```

The exact tooling may be selected by Codex but commands must be documented.

## 9. Local bootstrap

Expected UX:
```text
cp .env.example .env
docker compose up -d postgres valkey
pnpm install
pnpm db:migrate
pnpm test
pnpm dev
```

Telegram token may be optional when using fake notifier; a dedicated test bot is required for real alert smoke test.

## 10. Phase 0 report

Codex must produce:
- tests passed count;
- concurrency/idempotency evidence;
- P50/P95/P99 benchmark;
- actual schema migrations;
- exact run commands;
- remaining Phase 1 blockers;
- no claim that real platform connectors are working yet.
