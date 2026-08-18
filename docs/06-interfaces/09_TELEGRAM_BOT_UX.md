# Telegram Bot UX and Action Contract

## 1. Role

Telegram is the **primary action surface** because it provides immediate phone push. The web dashboard is the control plane.

An alert must be understandable in <=5 seconds.

## 2. Alert format

```text
🔥 HOT LEAD · 86/100
Threads · detected 4s ago
Author: @example

“Cần người làm landing page bán mỹ phẩm,
cần trong tuần, ib báo giá giúp.”

Why matched
✅ Buyer intent: “cần người làm”
✅ Service: “landing page”
✅ Commercial/contact: “báo giá”, “ib”
⏱ Published: 16:20:03

[🚀 OPEN POST] [📋 COPY REPLY]
[⭐ SAVE]      [❌ NOT RELEVANT]
[✅ CONTACTED] [⋯ MORE]
```

Show community/source name when available.

## 3. Priority visual semantics

- CRITICAL: `🚨 CRITICAL LEAD`
- HOT: `🔥 HOT LEAD`
- REVIEW digest: `🟡 REVIEW`

Do not claim control over the user's Telegram notification sound; client settings decide final push behavior.

## 4. Source content safety

Treat source text as untrusted:
- escape Telegram HTML/Markdown mode;
- limit length;
- avoid link injection;
- whitelist protocols for URL buttons;
- truncate with explicit ellipsis, preserving full text in database/detail UI if retained.

## 5. `OPEN POST`

Behavior:
1. If canonical public URL exists -> URL button.
2. If Android notification action exists -> secure JobRadar/companion open flow.
3. If no open action -> omit button or show a truthful unavailable state.

Never create a fabricated Facebook permalink.

## 6. `COPY REPLY`

Telegram Bot API supports `CopyTextButton`. Use it where supported by current Bot API/client behavior.

Reply text must:
- be short;
- not contain fabricated credentials/experience;
- use owner-approved placeholders;
- remain within current CopyTextButton length constraint;
- be previewable in dashboard.

Vietnamese default:
```text
Chào anh/chị, em có thể hỗ trợ phần này. Em đã xem yêu cầu và có thể trao đổi nhanh về phạm vi, thời gian và chi phí. Portfolio: {portfolio_url} · Liên hệ: {contact}
```

Short:
```text
Em nhận hỗ trợ được ạ. Em đã inbox anh/chị để trao đổi yêu cầu và báo giá. {contact}
```

English:
```text
Hi, I can help with this. I can quickly discuss scope, timeline, and a quote. Portfolio: {portfolio_url} · Contact: {contact}
```

## 7. Feedback buttons

### SAVE
Set saved state idempotently and edit button label/state.

### NOT RELEVANT
Store feedback. Optional follow-up reason:
- not buyer intent;
- job seeker;
- wrong service;
- spam;
- duplicate/old;
- other.

### CONTACTED
Write status event and `contacted_at`.

Callbacks:
- owner user/chat allowlist;
- opaque IDs only;
- no secrets in callback payload;
- idempotent writes.

## 8. Commands

Suggested:
- `/status`
- `/sources`
- `/hot`
- `/saved`
- `/mute <duration>`
- `/resume`
- `/help`

`/mute` is optional; CRITICAL policy must be explicit.

## 9. Async enrichment edit

When enrichment completes:
- edit same message;
- preserve deterministic evidence;
- add concise structured section:

```text
AI enrichment
Project: Landing page
Budget: ~5,000,000 VND
Urgency: High
Tech: unspecified
Suggested reply: ...
```

Label it as enrichment; never pretend inference came from source.

Do not send a second message unless configured escalation requires it.

## 10. Telegram retries

- 429 -> honor Retry-After;
- transient network -> bounded retry;
- invalid chat/permission -> permanent failure/operator alert;
- stale lead after outage -> mark `DELAYED` or expire per `alert_max_age`.

## 11. UX acceptance

For sources with a canonical URL:
- push -> source post in <=2 taps;
- copy reply in one extra tap.

For Facebook notification mode:
- button semantics must match measured capability level.
