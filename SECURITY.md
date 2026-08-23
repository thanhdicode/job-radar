# Security

## Vulnerability Reporting

Email: **hello@job-radar.dev** (do NOT file public issue)

Include: description, repro steps, impact, suggested fix.

## Controls

| Layer | Control |
|-------|---------|
| Input | Zod strict at all boundaries |
| Secrets | Env vars only; Pino redaction |
| Network | SSRF host lists; rate limiting |
| Data | No PII in logs; parameterized queries |
| Dashboard | Web Crypto PBKDF2; 24h session TTL |
| Android | Keystore; WorkManager retry |

## Connector Security

| Connector | Mitigation |
|-----------|------------|
| facebook-browser | Residential proxy; session warming; anti-detection |
| android-bridge | Auth token; rate limit; timestamp skew |
| discord | Privileged intent off; allowed guilds only |
| telegram-source | Webhook secret validation |

## Checklist for Contributors

- [ ] Never log secrets or env vars
- [ ] Never commit `.env` or credentials
- [ ] Zod validate all external input
- [ ] Parameterized DB queries only
- [ ] UTC for all timestamps
- [ ] Structured error codes, not raw exceptions
