# Job Radar — Deployment Guide

## Prerequisites

- Node.js 24 LTS
- pnpm 9+
- Docker and Docker Compose
- PostgreSQL 18 (or use Docker)
- Valkey/Redis 7 (or use Docker)

## Environment Setup

1. Copy `.env.example` to `.env`
2. Fill in all required values:
   - `DATABASE_URL` — PostgreSQL connection string
   - `VALKEY_URL` — Valkey/Redis connection string
   - `TELEGRAM_BOT_TOKEN` — Telegram bot token from @BotFather
   - `TELEGRAM_ALERT_CHAT_ID` — Target chat ID for alerts
   - `TELEGRAM_OWNER_USER_ID` — Owner's Telegram user ID
   - `SESSION_SECRET` — Random string for dashboard sessions
   - `ADMIN_EMAIL` — Dashboard admin email
   - `ADMIN_PASSWORD_BOOTSTRAP` — Dashboard admin password (hashed on startup)

3. Optional connector credentials:
   - `THREADS_ACCESS_TOKEN` — Threads API token
   - `X_BEARER_TOKEN` — X/Twitter API bearer token
   - `BLUESKY_JETSTREAM_URL` — Bluesky Jetstream endpoint
   - `MASTODON_ACCESS_TOKEN` — Mastodon API token
   - `TELEGRAM_SOURCE_BOT_TOKEN` — Telegram community source bot token
   - `DISCORD_BOT_TOKEN` — Discord bot token

4. Optional enrichment:
   - `ENRICHMENT_ENABLED=true`
   - `ENRICHMENT_PROVIDER=openai`
   - `ENRICHMENT_API_KEY=sk-...`
   - `ENRICHMENT_DAILY_COST_LIMIT_USD=1.0`

5. Optional Android bridge:
   - `ANDROID_BRIDGE_ENABLED=true`
   - `ANDROID_BRIDGE_AUTH_TOKEN=...`

## Docker Compose Deployment

```bash
# Start infrastructure
docker compose up -d postgres valkey

# Wait for PostgreSQL to be healthy
docker compose exec postgres pg_isready

# Run migrations
pnpm --filter @job-radar/database exec tsx src/migrate.ts

# Build all packages
pnpm build

# Start server
NODE_ENV=production node apps/server/dist/server.js &

# Start dashboard
cd apps/dashboard && npm run start &
```

## Verification

After deployment, verify:

1. **Health check**:
   ```bash
   curl http://localhost:3000/health
   ```

2. **Metrics endpoint**:
   ```bash
   curl http://localhost:3000/metrics
   ```

3. **Connector health**:
   ```bash
   curl http://localhost:3000/health/connectors
   ```

4. **Dashboard**:
   - Navigate to `http://localhost:3001`
   - Login with admin credentials
   - Verify overview page loads

5. **Telegram alert**:
   - Send a test message to a monitored community
   - Verify alert arrives in Telegram

## Migration

Migrations are idempotent and safe to run on startup:

```bash
pnpm --filter @job-radar/database exec tsx src/migrate.ts
```

Migration files are in `packages/database/migrations/` and are applied in order.

## Backup

See `docs/08-delivery/RUNBOOK.md` for backup procedures.

## Security Checklist

- [ ] `.env` file is not committed to git
- [ ] `.env` file has restricted permissions (`chmod 600 .env`)
- [ ] `SESSION_SECRET` is a random 32+ character string
- [ ] `ADMIN_PASSWORD_BOOTSTRAP` is a strong password
- [ ] `ANDROID_BRIDGE_AUTH_TOKEN` is a random 32+ character string
- [ ] PostgreSQL is not exposed to public internet
- [ ] Valkey is not exposed to public internet
- [ ] TLS is terminated by a reverse proxy (nginx/caddy) in production
- [ ] Dashboard is behind authentication
- [ ] Telegram webhook uses HTTPS with secret validation
- [ ] All connector credentials are stored in environment variables
- [ ] No secrets appear in logs (Pino redaction is configured)
