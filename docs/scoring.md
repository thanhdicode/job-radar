# Scoring System

## FastScore

Deterministic keyword scoring, P95 < 10ms. Zero LLM.

## Categories

| Category | Weight | Examples |
|----------|--------|----------|
| BUYER_INTENT | 30 | "cần người làm", "looking for", "tìm dev" |
| SERVICE_MATCH | 25 | "website", "React", "API", "automation" |
| TRANSACTION_CONTACT | 10 | "DM", "ib", "email", "quote" |
| URGENCY | 10 | "gấp", "today", "ASAP", "this week" |
| BUDGET_COMMERCIAL | 10 | "5tr", "$500", "paid", "budget" |
| SOURCE_PRIOR | 10 | Historical conversion (v1.2.0) |
| FRESHNESS | 5 | 0-5 based on age |

## Bands

| Band | Min Total | Meaning |
|------|-----------|---------|
| CRITICAL | 90 | Immediate action |
| HOT | 75 | High priority |
| REVIEW | 55 | Worth checking |
| STORE_ONLY | < 55 or suppressed | Low priority |

## Hard Negatives

- Job seeker ("đang tìm việc", "open to work") → suppressed
- Self-promotion without question → suppressed
- Education/course → suppressed
- Buyer-intent question overrides self-promo

## Output

```typescript
{
  scoringVersion: "fast-v1.1.0",
  relevanceScore: number,
  freshnessScore: number,
  total: number,
  band: "CRITICAL" | "HOT" | "REVIEW" | "STORE_ONLY",
  suppressed: boolean,
  suppressionReasons: string[],
  categories: ScoreCategory[]
}
```

## Tuning

1. Edit `packages/core/src/keywords.ts`
2. Edit `CATEGORY_WEIGHTS` in `packages/core/src/keywords.ts`
3. Run `pnpm test`
4. Bump `SCORING_VERSION`

## Feedback Loop (v1.2.0)

User actions (NOT RELEVANT, CONTACTED, WON) feed back into weight auto-tuning via `scoring_feedback` table + `source_prior` table.
