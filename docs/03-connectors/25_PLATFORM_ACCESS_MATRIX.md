# Platform Access Matrix — Architecture Snapshot 2026-08-11

| Platform | Preferred mechanism | Freshness mode | MVP | Important constraint |
|---|---|---|---|---|
| Threads | Official keyword search | `RECENT` polling | Tier A | cadence must adapt to current rate/quota |
| X | Official Filtered Stream/webhook | near-real-time stream | Tier A | plan/rule/cost limits |
| Bluesky | AT Protocol firehose | realtime stream | Tier A | new self-host Jetstream repo pre-1.0 caveat |
| Mastodon | official SSE/WebSocket | realtime per configured instance | Tier A | not whole Fediverse |
| Telegram | Bot API webhook for authorized chats | realtime updates | Tier A | bot access/privacy mode |
| Discord | official Gateway | realtime | Tier A | bot install + intents/message-content rules |
| Facebook Groups | owner Android notifications | platform push dependent | Tier B spike | notification content/link not guaranteed |
| Reddit | official Data API | API dependent | Tier B | current terms/access review |
| RSS/public site | RSS/API/approved Crawlee | source dependent | Tier B | source-specific terms/robots |
| YouTube | official Data API search/poll | polling | Optional | not primary lead source |
| LinkedIn | no unauthorized crawler | — | Blocked | current terms prohibit unauthorized scraping/automation |
| TikTok | no general commercial research feed assumed | — | Deferred | Research API eligibility/use restrictions |

## Coverage philosophy

Do not optimize for the raw number of platform logos. Optimize:
`expected useful leads × freshness × precision × source reliability ÷ operational/risk cost`.

A connector with excellent authorized realtime delivery and a small but relevant community can outperform a fragile high-coverage scraper.

## Phase priority

1. Core synthetic vertical slice.
2. Threads.
3. X.
4. Bluesky.
5. One or more Telegram/Discord/Mastodon communities.
6. Facebook Android spike in parallel when physical phone is available.
7. Dashboard.
8. Reddit/RSS/public sources after source/access review.

## Re-check rule

This matrix is a dated decision aid, not a perpetual promise. Immediately before implementing a source:
- re-open official docs;
- check scopes, pricing/rate limits, app review and terms;
- update this matrix/ADR when materially changed.
