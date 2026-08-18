# Security, Privacy and Platform Compliance

## 1. Assets

Protect:
- source OAuth/API tokens;
- Telegram bot token/chat identity;
- Android device credential;
- admin session;
- opportunity/contact content;
- checkpoints/configuration;
- backups.

## 2. Threats

- secret leakage in logs/git;
- forged webhooks/Android events;
- replay attack;
- dashboard takeover;
- XSS/Telegram markup injection from source text;
- SSRF via source URL;
- dependency compromise;
- platform account restriction from unsupported automation;
- overcollection via Android Notification Access.

## 3. Secret handling

Mandatory:
- `.env` gitignored;
- `.env.example` names/placeholders only;
- production secrets injected by environment/secret store;
- logger redaction for authorization, cookies, API keys, refresh tokens, webhook secrets;
- source credential API returns metadata only;
- rotation/revocation path documented.

## 4. HTTP security

- TLS external;
- Secure + HttpOnly + SameSite cookies;
- CSRF-safe mutation strategy;
- CSP/security headers;
- origin validation;
- login/webhook/bridge rate limits;
- body-size limits;
- safe error messages.

## 5. Untrusted source content

- escape Telegram;
- escape web UI;
- no raw source HTML;
- validate URL protocols;
- no arbitrary server-side fetch unless dedicated SSRF-safe fetcher;
- limit lengths;
- normalize control characters.

## 6. Android privacy boundary

- explicit OS permission;
- package allowlist **before persistence**;
- unrelated notifications discarded;
- short retention;
- owner pause/revoke;
- device credential revocable;
- notification text not sent to AI unless owner enables enrichment.

## 7. Access-basis registry

Every enabled source stores:
- access basis;
- current terms/docs link;
- reviewed_at date;
- scopes/permissions metadata;
- operator note.

Examples:
- official API;
- official stream;
- authorized bot;
- owner-device notification;
- approved public feed;
- approved public crawl.

## 8. Platform rules

### Meta/Facebook
Meta's Automated Data Collection Terms state that automated data collection under those terms requires express written permission. Do not use Crawlee/Playwright as a workaround for unavailable group API access.

Android bridge processes a notification already delivered to the owner's device after user-granted OS permission; it still minimizes data and does not reverse-engineer Facebook.

### Threads
Use official API only; re-check current Meta scope/app-review requirements immediately before enablement.

### X
Official API/stream only. Respect plan/cost/rule/rate limits.

### LinkedIn
Current user/crawling terms prohibit unauthorized automated crawling and automated engagement. No scraper/bot.

### TikTok
Research API eligibility is not a general commercial lead monitor. Defer.

### Reddit
Current 2026 Data API/Developer Terms require explicit review for intended use before enablement.

## 9. Hard prohibited implementation

- CAPTCHA bypass;
- stealth browser/fingerprint evasion;
- proxy rotation to defeat controls;
- account farms;
- credential/cookie theft;
- unauthorized private-data collection;
- rate-limit evasion;
- generalized auto-comment spam;
- undocumented private API reverse engineering.

## 10. Encryption

- TLS in transit;
- host/cloud disk encryption;
- application-level token encryption or secret manager;
- key version for rotation;
- encrypted off-host backups.

## 11. Dependency security

CI:
- committed lockfile;
- secret scan;
- dependency/security scan;
- pinned tested container versions/digests for release;
- optional SBOM;
- deliberate major upgrades.

## 12. Incident response

If credential exposure:
1. disable source;
2. revoke/rotate;
3. invalidate affected sessions/device tokens;
4. inspect safe audit/log scope;
5. redeploy;
6. document root cause;
7. add regression control.

If platform sends cease/error indication:
- stop connector;
- preserve logs/config evidence;
- do not attempt evasion;
- review official terms/support path.

## 13. Retention/delete

- raw payload expiry job;
- owner can delete leads;
- device revoke/delete;
- backups have a documented lifecycle;
- do not promise immediate physical erasure from already-created backup snapshots.

## 14. Security release gate

- [ ] no secret in repo/history/build artifact;
- [ ] webhook/bridge auth tests;
- [ ] log redaction tests;
- [ ] XSS/Telegram escaping;
- [ ] SSRF controls;
- [ ] dashboard auth/CSRF;
- [ ] Android package filter;
- [ ] access basis reviewed for every enabled connector.
