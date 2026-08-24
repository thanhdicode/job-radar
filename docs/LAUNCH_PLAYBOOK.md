# JobRadar Viral Launch & Trending Playbook

This playbook provides battle-tested distribution templates to propel JobRadar onto **GitHub Trending Top 10**, Hacker News frontpage, and developer communities.

---

## 1. Hacker News — Show HN Submission

### Title
> **Show HN: JobRadar – Real-time opportunity intelligence engine with sub-250ms alert latency**

### Post Body
```markdown
Hey HN,

As freelance developers, speed to first reply determines whether you get a contract. Most job aggregators run periodic daily scrapers or dump unstructured noise.

We built JobRadar (MIT): an open-source real-time intelligence engine that watches 8+ developer sources (Threads, X stream, Bluesky Jetstream, Discord, Facebook crawler, ATS APIs like Greenhouse/Lever, and RSS).

Key architectural decisions:
1. Zero LLM in the hot path: FastScore classifies buyer-intent vs job-seekers in ~1.2ms using folded diacritics and hard-negative suppression.
2. In-memory bitwise Simhash (64-bit) for near-duplicate detection before hitting PostgreSQL.
3. Sub-250ms P50 latency from connector ingestion to Telegram alert with one-click interactive actions (OPEN / COPY REPLY / NOT RELEVANT).
4. Feedback loop: user actions calibrate source priors and category weights automatically.

Code: https://github.com/job-radar/job-radar
Live Demo: https://job-radar.vercel.app

Stack: Node.js 24 LTS, TypeScript strict, Fastify v5, PostgreSQL 18, Valkey 8, Next.js 14.

We’d love feedback on our scoring heuristics and connector architectures!
```

---

## 2. Twitter / X Viral Thread Blueprint

### Tweet 1 (Hook)
> Most freelance jobs are won by the first person who responds with proof of competence.
>
> But watching 10 different feeds is impossible.
>
> So we open-sourced JobRadar: a real-time radar that turns public feeds into your private deal flow in &lt;250ms. ⚡️
>
> 🧵 Here is how we engineered it (zero-LLM hot path):
> [Include 15s Demo Video / GIF]

### Tweet 2 (The Architecture)
> Why is it fast?
>
> We banned external LLMs from the critical alert path.
>
> Ingestion &rarr; Normalizer &rarr; FastScore (1.2ms) &rarr; Simhash Near-Dedup &rarr; PostgreSQL atomic intent &rarr; Telegram push.
>
> Total P50 latency: **84ms**. P95: **310ms**.

### Tweet 3 (Multi-platform Connectors)
> Supported sources:
> • Bluesky Jetstream (WebSocket firehose)
> • X (Twitter) Filtered Stream
> • Meta Threads API
> • ATS public JSON endpoints (Greenhouse, Lever, Ashby)
> • Discord community gateways
> • Facebook Groups (Playwright + anti-detect)
> • RSS / Atom feeds

### Tweet 4 (Deterministic Scoring)
> We built FastScore to filter noise:
> ✅ Buyer intent ("need a developer to build...")
> ❌ Self-promotion suppression ("I build websites...")
> ❌ Education spam ("Free React course...")
>
> Bounded weights auto-tune from your Telegram thumbs up/down actions.

### Tweet 5 (100% Open Source & Self-Hostable)
> One command to run locally:
> `docker compose up -d && pnpm dev`
>
> Full Next.js 14 control plane with live SSE telemetry and analytics.
>
> ⭐ Star the repo on GitHub: https://github.com/job-radar/job-radar

---

## 3. Reddit Post Blueprint (r/programming & r/typescript)

### Title
> **JobRadar: Building a real-time lead engine with strict TypeScript, sub-250ms SLOs, and Simhash near-dedup**

### Focus
- Emphasize engineering taste: Strict TypeScript, no `any`, Zod at boundaries, Pino secret redaction, PostgreSQL transactional idempotency guarantees.
- Share link to architecture doc: `docs/architecture.md`.

---

## 4. Product Hunt Launch Checklist

- [ ] **Tagline**: Real-time opportunity intelligence engine for developers
- [ ] **Thumbnail**: `docs/assets/logo.svg`
- [ ] **Gallery**: Overview dashboard, Lead detail modal, Latency trend charts, Telegram action alert screenshot
- [ ] **Maker Comment**: Focus on problem solved for freelance engineers & agencies
