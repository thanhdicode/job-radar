# Open-Source Reuse Plan

Pin exact tested versions at implementation/release time. Never use mutable `latest` tags in production.

| Component | Use | License/status note | Decision |
|---|---|---|---|
| `fastify/fastify` | HTTP/webhook API | MIT, v5 current line | USE |
| `taskforcesh/bullmq` | background queues/retry | MIT, active | USE |
| `grammyjs/grammY` | Telegram Bot API | MIT, active | USE |
| `valkey-io/valkey` | Redis-protocol KV/queue backing | open-source LF project; verify release license bundle | USE |
| PostgreSQL | durable DB | PostgreSQL License | USE |
| `apify/crawlee` | approved public crawling | Apache-2.0, active | CONDITIONAL |
| `DIYgod/RSSHub` | source -> RSS sidecar | AGPL-3.0; license implications | OPTIONAL |
| `bluesky-social/atproto` | AT Protocol support | verify exact package license/version | USE AS NEEDED |
| `bluesky-social/jetstream` | simplified stream | current repo pre-1.0 caveat | DO NOT hard-depend/self-host MVP |

## Rules for reuse

1. Prefer official platform/protocol SDKs.
2. Review license before copying source code.
3. Prefer dependency/sidecar over copying a codebase.
4. Record exact version and container digest in release manifest.
5. Adapter-wrap third-party libraries.
6. Upgrade connector libraries only with contract tests/soak.
7. A crawler library is never permission to scrape a restricted platform.

## Crawlee

Appropriate:
- public job board with allowed crawling;
- approved website with no API;
- conservative source-specific extractor.

Not appropriate:
- Facebook/LinkedIn stealth crawling;
- private authenticated content without authorization;
- bypassing robots/rate limits/CAPTCHA.

## RSSHub

Useful to normalize many public feeds, but it is AGPL-3.0. If used in a commercial product:
- keep deployment boundaries clear;
- review obligations;
- document whether modified;
- do not assume every RSSHub route is permitted by its upstream source.

## Current project status notes from research

At 2026-08-11:
- Fastify v5 docs are current.
- BullMQ is actively maintained.
- grammY is actively maintained.
- Crawlee is actively maintained.
- PostgreSQL 18 is current stable.
- Node 24 is LTS.
- new Bluesky Jetstream repo should be treated as not-yet-stable for hard self-host dependency.

Codex must re-check current releases before pinning.
