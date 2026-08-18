# Source References — Checked 2026-08-11

This is a research snapshot. Platform behavior changes. Before implementing a connector, Codex must re-open **current official documentation** and update the corresponding ADR/spec if needed.

## Android
- NotificationListenerService:  
  https://developer.android.com/reference/kotlin/android/service/notification/NotificationListenerService

## Facebook / Meta
- Facebook group notification settings / All Posts:  
  https://www.facebook.com/help/187225274663021/
- Meta Automated Data Collection Terms:  
  https://www.facebook.com/legal/automated_data_collection_terms
- Facebook Help on scraping/automated collection:  
  https://www.facebook.com/help/463983701520800/

## Threads
- Official Meta Threads API Postman workspace:  
  https://www.postman.com/meta/threads/overview
- Official keyword search request (`keyword_search`, `RECENT`, fields/scopes):  
  https://www.postman.com/meta/threads/request/34203612-b3b2c12a-7ce6-4d86-a3c6-6d31e3b66ea1

## X
- Filtered Stream introduction:  
  https://docs.x.com/x-api/posts/filtered-stream/introduction
- Filtered Stream quickstart:  
  https://docs.x.com/x-api/posts/filtered-stream/quickstart
- Rule construction/best practices:  
  https://docs.x.com/x-api/posts/filtered-stream/integrate/build-a-rule

## Bluesky
- Firehose:  
  https://docs.bsky.app/docs/advanced-guides/firehose
- Jetstream repository/caveat:  
  https://github.com/bluesky-social/jetstream

## Mastodon
- Streaming API:  
  https://docs.joinmastodon.org/methods/streaming/

## Telegram
- Bot API:  
  https://core.telegram.org/bots/api
- Webhooks:  
  https://core.telegram.org/bots/webhooks

## Discord
- Gateway / intents:  
  https://docs.discord.com/developers/events/gateway

## Reddit
- Data API Terms (revised 2026-07-20):  
  https://redditinc.com/policies/data-api-terms
- Developer Terms:  
  https://redditinc.com/policies/developer-terms

## LinkedIn
- User Agreement:  
  https://www.linkedin.com/legal/user-agreement
- Crawling Terms:  
  https://www.linkedin.com/legal/crawling-terms
- Prohibited software/extensions help:  
  https://www.linkedin.com/help/linkedin/answer/a1341387

## TikTok
- Research API:  
  https://developers.tiktok.com/products/research-api/
- Research API FAQ:  
  https://developers.tiktok.com/doc/research-api-faq

## Runtime / infrastructure
- Node release lifecycle:  
  https://nodejs.org/en/about/previous-releases
- Node download/current LTS:  
  https://nodejs.org/en/download
- Fastify v5 docs:  
  https://fastify.dev/docs/v5.7.x/
- PostgreSQL current docs:  
  https://www.postgresql.org/docs/current/
- PostgreSQL 18 release:  
  https://www.postgresql.org/docs/current/release-18.html

## Open source
- https://github.com/fastify/fastify
- https://github.com/taskforcesh/bullmq
- https://github.com/grammyjs/grammY
- https://github.com/valkey-io/valkey
- https://github.com/apify/crawlee
- https://github.com/DIYgod/RSSHub
- https://github.com/bluesky-social/atproto

## Verification rule

When this snapshot and an official current platform document conflict:
1. current official source wins;
2. update this file;
3. update connector spec;
4. add/update ADR;
5. explain behavior change;
6. never invent an undocumented evasion workaround.
