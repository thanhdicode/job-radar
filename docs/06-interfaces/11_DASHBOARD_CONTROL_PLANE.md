# Dashboard / Control Plane

## 1. Principle

The dashboard configures/observes JobRadar. It never participates in the hot alert path.

## 2. `/overview`

Show:
- HOT/CRITICAL last 24h;
- connector health;
- internal latency P50/P95/P99;
- Telegram send success;
- false-positive feedback rate;
- top sources by relevant/contacted/won;
- incidents/auth expiry.

## 3. `/leads`

Server-paginated filters:
- band;
- status;
- source;
- community;
- language;
- score;
- saved;
- date range;
- text query.

Lead detail:
- canonical content;
- all source observations/cross-posts;
- source/open links;
- exact timestamps;
- latency waterfall;
- FastScore evidence;
- enrichment;
- feedback/status timeline;
- Telegram notification state;
- outcome/revenue.

## 4. `/sources`

Fields:
- name/type;
- enabled;
- status;
- access basis + review date;
- last event/success/error;
- lag;
- auth expiry metadata;
- rate-limit state;
- test connection;
- enable/disable.

Credential secret values are never returned/rendered.

## 5. `/rules`

- keyword packs;
- terms by category;
- hard negatives;
- category weights;
- service profile;
- source/community prior;
- threshold;
- mode `FREELANCE_ONLY` etc.;
- sample-text evaluator;
- corpus metrics preview;
- activate immutable new version.

## 6. `/replies`

- locale/service templates;
- owner contact;
- portfolio URL;
- placeholder validation;
- copy preview;
- default template.

No “send to platform” button in MVP.

## 7. `/analytics`

Funnels:
`detected -> alerted -> opened -> contacted -> client replied -> won`.

Breakdowns:
- source;
- community;
- keyword/rule;
- language;
- score band;
- time-of-day;
- response latency;
- optional revenue.

Use smoothed rates for small samples.

## 8. `/devices`

Android:
- pair;
- last seen;
- app/device version metadata;
- capability level;
- notification count/health;
- revoke.

## 9. `/settings`

- timezone;
- Telegram destination;
- quiet hours;
- retention;
- alert max age;
- enrichment OFF/ON/provider;
- budget/cost caps;
- owner service profile.

## 10. Authentication

MVP:
- no public registration;
- one owner/admin;
- secure HTTP-only session;
- Argon2id if password auth;
- login rate limit;
- CSRF-safe mutation pattern;
- origin validation.

TOTP can be Phase 5 hardening.

## 11. Live UI

SSE is sufficient for:
- new lead;
- connector status;
- job progress.

Do not add WebSocket unless there is a measured feature requiring bidirectional realtime.

## 12. Security/UX

- never render raw HTML;
- no secret fields;
- destructive actions confirm;
- status uses text + icon, not color only;
- keyboard accessible;
- WCAG AA target;
- timestamps show relative + exact.
