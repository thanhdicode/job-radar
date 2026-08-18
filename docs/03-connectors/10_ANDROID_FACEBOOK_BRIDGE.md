# Android Facebook Notification Bridge

## 1. Status

**CONDITIONAL. FB-0 feasibility spike is mandatory.**

The component uses Android's documented Notification Listener capability on the owner's own phone. It is not a Facebook scraper and does not reverse-engineer Facebook private APIs.

## 2. Research basis

Facebook allows a group member to select `All Posts` notifications. Android `NotificationListenerService`, after explicit user-granted Notification Access, receives callbacks when notifications are posted.

What Android exposes from the Facebook notification depends on Facebook app version/device/notification style. Full post body and canonical permalink are **unproven**.

## 3. FB-0 objective

Answer with measurements:
1. What title/text/bigText/subText is exposed?
2. Can group identity be inferred reliably?
3. How often is content truncated?
4. Are notifications bundled into summaries?
5. Does `contentIntent` reliably reopen the relevant Facebook context?
6. Is any canonical URL legitimately available?
7. What is Facebook post -> Android push delay?
8. Does listener remain reliable with screen off/reboot/background restrictions?

## 4. Diagnostic flavor

First create a local-only diagnostic app.

For allowlisted official Facebook package only, display:
- package name;
- notification key;
- system post time;
- title;
- text;
- bigText;
- subText;
- summaryText;
- category;
- group key;
- flags;
- contentIntent presence;
- visible action names/count;
- summary/bundle flag.

Do **not** dump/upload arbitrary extras.

## 5. Hardware test matrix

Minimum:
- 3 Facebook groups set to All Posts;
- >=20 controlled/new notifications;
- short text;
- long post;
- photo + caption;
- post with little/no text;
- multiple posts arriving near each other;
- bundled summary;
- screen on/off;
- Facebook foreground/background;
- phone reboot;
- Wi‑Fi and mobile network;
- temporary offline;
- battery optimization on/off;
- tap notification vs leave it pending.

Where source publication time can be observed manually, record it for latency comparison.

## 6. PASS gate

Production bridge is justified if:
- >=90% of sampled job-like notifications either expose enough text to classify **or** provide a reliable open action;
- listener/background delivery survives 24h soak;
- open workflow is practical;
- package-level data minimization is enforceable.

If classification coverage is lower but open action is useful, capability can be `FB_ALERT_ONLY`.

Never label the feature “full Facebook group crawler”.

## 7. Capability levels

- `FB_DISABLED`
- `FB_ALERT_ONLY`
- `FB_OPEN_NOTIFICATION`
- `FB_FULL_LINK` — only if a legitimate URL is actually exposed/available.

Dashboard shows level per paired device.

## 8. Production flow

```text
Facebook notification
  -> Android OS
  -> FacebookNotificationListener
  -> package filter FIRST
  -> minimized payload
  -> local dedup/pending store
  -> immediate HTTPS attempt
  -> WorkManager retry if needed
  -> JobRadar bridge endpoint
  -> normal opportunity engine
  -> Telegram
```

## 9. Listener design

`FacebookNotificationListener : NotificationListenerService`

On `onNotificationPosted`:
1. read package name;
2. return immediately if not in allowlist;
3. extract only approved fields;
4. create local event ID;
5. local dedup by notification key + payload hash;
6. persist pending record;
7. trigger lightweight immediate upload;
8. return quickly.

Do not perform heavy AI/network loops inside callback.

## 10. Local storage

Room/SQLite optional:
- event ID;
- notification key;
- minimized payload;
- payload hash;
- created time;
- attempt count;
- last attempt/error;
- state SENT/PENDING/FAILED.

Short retention and production debug logging OFF by default.

## 11. Device pairing

1. Dashboard creates single-use pairing code/QR.
2. Companion sends code to HTTPS pairing endpoint.
3. Server returns revocable per-device credential.
4. App stores credential with Android Keystore-backed protection.
5. Server stores token hash/key metadata.
6. Pairing code expires quickly and cannot be reused.

## 12. Upload security

Request includes:
- device ID;
- event ID;
- occurredAt;
- nonce;
- payload hash;
- bearer credential or signature.

Server:
- TLS only;
- validates device enabled;
- timestamp skew window;
- nonce replay cache;
- rate limit;
- body size;
- package allowlist;
- schema;
- idempotency on event ID.

## 13. Opening Facebook

Critical architectural constraint: Android `PendingIntent` is local OS state and cannot be serialized to Telegram/server.

Potential workflow:
- companion keeps opaque mapping from `notificationRef` to still-valid local notification/open action;
- Telegram button/deep-link invokes companion with opaque JobRadar event ID;
- companion verifies event/device and invokes local `contentIntent` if still valid;
- otherwise opens Facebook generic fallback or displays “original notification is no longer available.”

Do not reverse-engineer private Facebook URLs to improve this.

## 14. Privacy

Notification Access is powerful:
- onboarding must explain it;
- only allowlisted packages processed;
- unrelated apps discarded before storage;
- owner can pause/revoke;
- short local/server retention;
- no LLM forwarding by default;
- delete/revoke controls.

## 15. Battery/background

Measure on real device. Use documented Android mechanisms. Avoid a permanent foreground service unless measurement and Android policy truly require it.

## 16. FB-0 deliverable

Codex produces `docs/FACEBOOK_SPIKE_RESULT.md` containing:
- device/Android/Facebook versions;
- test matrix counts;
- field availability percentages;
- open-action success;
- push delay P50/P95/max;
- listener/backend delay;
- failures;
- PASS/ALERT_ONLY/FAIL recommendation.
