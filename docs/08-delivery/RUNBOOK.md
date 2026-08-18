# Job Radar — Production Runbook

## Overview

This runbook covers operational procedures for the Job Radar production deployment.

## Services

| Service | Port | Description |
|---------|------|-------------|
| PostgreSQL | 5432 | Primary database |
| Valkey/Redis | 6379 | Queue and cache |
| Server API | 3000 | Fastify HTTP server |
| Dashboard | 3001 | Next.js control plane |
| Prometheus | 9090 | Metrics scraper (optional) |
| Grafana | 3002 | Dashboards (optional) |

## Startup

### Development

```bash
# Start infrastructure
docker compose up -d postgres valkey

# Run migrations
pnpm --filter @job-radar/database exec tsx src/migrate.ts

# Start server
pnpm --filter @job-radar/server run dev

# Start dashboard (separate terminal)
pnpm --filter @job-radar/dashboard run dev
```

### Production

```bash
# Build all packages
pnpm build

# Run migrations
pnpm --filter @job-radar/database exec tsx src/migrate.ts

# Start server
NODE_ENV=production node apps/server/dist/server.js

# Start dashboard
cd apps/dashboard && npm run start
```

## Backup

### Manual backup

```bash
./infra/backup.sh ./backups
```

### Automated backup (cron)

Add to crontab:
```
0 2 * * * cd /opt/job-radar && ./infra/backup.sh ./backups >> /var/log/job-radar-backup.log 2>&1
```

Backups are retained for 7 days. The script automatically removes older backups.

## Restore

### From backup

```bash
./infra/restore.sh ./backups/jobradar-20260115T020000Z.sql.gz
```

The script requires explicit confirmation (`CONFIRM`) before overwriting data.

## Restart behavior

- The server handles `SIGTERM` and `SIGINT` gracefully.
- All connectors are stopped cleanly on shutdown.
- In-flight HTTP requests are completed before shutdown.
- BullMQ jobs are persisted in Valkey and resumed on restart.
- Connector checkpoints are persisted in PostgreSQL.
- Idempotency is preserved: duplicate events after restart are deduplicated.

## Health checks

### Server health

```bash
curl http://localhost:3000/health
```

Returns:
```json
{
  "status": "ok",
  "uptime": 12345,
  "workspace": "00000000-0000-0000-0000-000000000001"
}
```

### Connector health

```bash
curl http://localhost:3000/health/connectors
```

Returns per-connector status including:
- `enabled`
- `status` (running/stopped/error)
- `lastEventAt`
- `lastErrorAt`
- `metrics`

### Metrics (Prometheus)

```bash
curl http://localhost:3000/metrics
```

## Secret scanning

### Pre-commit

The project uses ESLint rules to prevent secrets in source:
- No hardcoded API keys
- No credentials in logs
- Environment variables for all secrets

### Manual scan

```bash
# Check for common secret patterns
grep -rn "sk-\|Bearer \|password\|secret\|token" apps/ packages/ --include="*.ts" --exclude-dir=node_modules | grep -v ".test." | grep -v ".env.example" | grep -v "process.env"
```

Expected: only references to environment variables, no hardcoded values.

## Common issues

### PostgreSQL connection refused

1. Check Docker container: `docker ps | grep postgres`
2. Check health: `docker inspect job-radar-postgres-1 --format='{{.State.Health.Status}}'`
3. Restart: `docker compose restart postgres`
4. Wait for healthy state before starting server

### Valkey connection refused

1. Check Docker container: `docker ps | grep valkey`
2. Restart: `docker compose restart valkey`

### Telegram bot not sending

1. Check `TELEGRAM_BOT_TOKEN` is set
2. Check `TELEGRAM_ALERT_CHAT_ID` is set
3. Verify bot is admin in the target chat
4. Check server logs for Telegram API errors
5. Test: `curl https://api.telegram.org/bot<TOKEN>/getMe`

### Connector not receiving events

1. Check connector health: `GET /health/connectors`
2. Check source is enabled in database
3. Check credentials are valid
4. Check allowlists are configured
5. Check server logs for connector errors

### Dashboard not loading

1. Check `NEXT_PUBLIC_API_URL` is set
2. Check server is running on port 3000
3. Check `ADMIN_EMAIL` and `ADMIN_PASSWORD_BOOTSTRAP` are set
4. Check browser console for CORS errors

## Soak testing

### 24-hour soak checklist

- [ ] Server runs for 24 hours without crash
- [ ] Memory usage stays bounded (no leak)
- [ ] All connectors maintain connection
- [ ] No duplicate alerts for same event
- [ ] Metrics are collected throughout
- [ ] Health endpoint responds throughout
- [ ] Database connections are recycled properly
- [ ] BullMQ jobs complete without stuck states

### Android listener soak (BLOCKED_EXTERNAL — requires physical device)

- [ ] Listener survives 24-hour soak
- [ ] Notifications delivered while screen off
- [ ] Notifications delivered after reboot
- [ ] No memory leak in listener service
- [ ] WorkManager retries succeed after network restoration
