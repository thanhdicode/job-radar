# Scoring and Classification

## 1. Purpose

Detect **buyer intent**, not technology mentions. The first score must be deterministic, explainable, cheap and versioned.

## 2. FastScore v1

Each category contributes its weight **at most once**. Multiple matched terms produce evidence but do not repeatedly add category weight.

| Category | Max |
|---|---:|
| BUYER_INTENT | 30 |
| SERVICE_MATCH | 25 |
| TRANSACTION_CONTACT | 15 |
| URGENCY | 10 |
| BUDGET_COMMERCIAL | 10 |
| SOURCE_PRIOR | 5 |
| FRESHNESS | 5 |

Total clamped 0–100.

## 3. Hard negative layer

Examples:
- “em đang tìm việc”
- “looking for work”
- “open to work”
- “nhận làm website” when author advertises themselves
- course/tutorial/bootcamp;
- portfolio/showcase;
- news/repost;
- obvious spam/scam;
- irrelevant permanent recruitment under freelance-only profile.

Action:
- `SUPPRESS`
- or `CAP_AT_REVIEW` when ambiguous.

Suppression runs before final alert band.

## 4. Buyer intent rule

High confidence requires either:
- acquisition/request verb + person/provider + service/help object; or
- a strong direct service request.

Positive:
- “cần người làm website”
- “tìm dev làm dashboard”
- “ai nhận fix lỗi Shopify không”
- “cần bên làm tool automation”
- “looking for someone to build a website”
- “need a developer to integrate this API”

Negative:
- “mình là dev đang tìm job”
- “khóa học web developer”
- “share source code tool miễn phí”

## 5. Matcher

Use phrase/token matching optimized for a large rule set. Aho-Corasick is appropriate for many literal phrases.

Maintain:
- diacritics-preserving normalized form;
- accent-folded search form;
- token/sentence positions.

Regex:
- only vetted rules;
- bounded/safe patterns;
- never one giant catastrophic regex.

## 6. Context

Ambiguous words (`web`, `app`, `tool`, `dev`) need nearby buyer-intent context unless they are inside a very strong phrase.

`website đẹp quá` ≠ lead.  
`cần người làm website đẹp hơn` = lead.

## 7. Source prior

Source/community prior is applied only after minimum BUYER_INTENT + SERVICE_MATCH conditions. It cannot turn irrelevant text into a lead.

Later calculate a smoothed prior from:
- relevant feedback;
- contacted rate;
- reply rate;
- win rate.

Do not overfit tiny samples.

## 8. Freshness

Initial configurable proposal:
- <=1 min: 5
- <=5 min: 4
- <=15 min: 3
- <=60 min: 1
- older/unknown: 0

Store relevance and freshness separately:
- `relevance_score`
- `freshness_score`
- `opportunity_score`.

This keeps offline classifier evaluation independent from time.

## 9. Bands

- CRITICAL >=90
- HOT >=75
- REVIEW >=55
- STORE_ONLY below 55

Thresholds are configuration, not magic constants spread through code.

## 10. Async AI enrichment

Optional interface:

```ts
interface EnrichmentProvider {
  enrich(input: {
    text: string;
    sourceContext?: string;
    deterministicEvidence: Evidence[];
  }): Promise<EnrichmentResult>;
}
```

Strict structured output:
- buyer intent confidence;
- project type;
- technologies;
- budget min/max/currency;
- urgency;
- spam risk;
- short summary;
- suggested response;
- reason codes.

Rules:
- timeout;
- max concurrency;
- daily cost guard;
- retries bounded;
- invalid output rejected;
- result stores provider/model/config version;
- never blocks initial Telegram alert.

## 11. Calibration corpus

Before MVP:
- >=200 Vietnamese labeled examples;
- >=100 English examples;
- positive, negative, ambiguous;
- hard cases involving `nhận`, `tìm job`, recruitment, quote requests;
- keep source metadata separate from labels.

Suggested JSONL:
```json
{"text":"Cần người làm landing page, budget 5tr, ib","buyerIntent":true,"serviceRelevant":true,"expectedBandMin":"HOT","reason":"explicit buyer+service+budget+contact"}
```

## 12. Release metrics

CI computes:
- HOT+ precision — primary;
- HOT+ recall;
- confusion matrix;
- false alerts / 100 events;
- band changes versus previous scoring version.

Scoring changes that make HOT precision <85% fail release gate unless owner explicitly accepts/relabels corpus.

## 13. Versioning

Examples:
`fast-v1.0.0`, `fast-v1.1.0`.

Never rewrite historical score rows. Reprocessing creates new score results tied to new version.
