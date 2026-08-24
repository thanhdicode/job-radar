# GitHub Trending Playbook — OpenJob

> Consolidates and supersedes `TOP10_TRANSFORMATION_STRATEGY.md` (draft).
> Goal: make OpenJob genuinely star-worthy, then earn trending placement
> through credibility — never through inflated claims.

## Principle: evidence over marketing

Everything public must be reproducible from the repo. Benchmarks cite
`docs/benchmarks.md`; test counts come from actual runs; the connector
catalog lists blocked platforms with evidence. Trending rewards repos that
look finished **and** are.

## Phase 1 — First impression (done in this repo, verify before launch)

- [x] Hero README with value prop, verified benchmark table, mermaid diagram
- [x] Bilingual docs entry (`README.md` EN / `README.vi.md` VI)
- [x] CI badge set (fix `YOUR_GH_ORG` placeholders after repo rename)
- [x] **Screenshot**: dashboard leads feed → `docs/assets/dashboard.png`
      (capture via `apps/dashboard/e2e/capture-dashboard.mjs` with both
      servers running) — embedded in README
- [ ] **Demo GIF** (≤ 10 s): synthetic lead → Telegram alert lands
- [ ] Social preview image (repo Settings → Social preview, 1280×640)

## Phase 2 — Launch week mechanics

1. Rename the GitHub repo to `openjob`; update README badge URLs.
2. Pin 3 issues: "Add connector X", "Improve VI docs", "Dashboard dark-mode
   polish" with reproduction steps + pointers at the connector guide.
3. Enable GitHub Discussions (Q&A category) — link in README.
4. Ship v1.0.0 release with polished notes (CHANGELOG is prepared).
5. Post where the audience already is (VN freelancer groups, r/freelance,
   HN Show HN draft): lead with the *problem* (job-seeker spam) not the tech.
6. Timing: Tue–Thu, 06:00–08:00 UTC gets the longest trending window.

## Phase 3 — Credibility flywheel

- Publish a weekly "leads ingested" stat from a real deployment (opt-in).
- Architecture deep-dive post: "Why there is no LLM in our alert path".
- Connector contribution template so community PRs stay deterministic
  (candidate-gate + mapper tests required by CI).
- Keep `docs/benchmarks.md` honest: re-run on every major dependency bump.

## Phase 4 — Retention signals trending algorithms weigh

- Response time on issues < 24 h during launch month.
- Release cadence: minor every 2–3 weeks visible in Releases tab.
- Good-first-issue queue never empty (label `good first issue`).

## Honest-limitations section (keep!)

State publicly what OpenJob does NOT do: it is not a job board, does not
scrape platforms that forbid it (catalog documents each decision), and the
AI enrichment is opt-in because it sends text to an external provider.
