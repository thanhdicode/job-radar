# Getting Started

## Quick Start

```bash
git clone https://github.com/job-radar/job-radar.git
cd job-radar
cp .env.example .env
docker compose up -d postgres valkey
pnpm install
pnpm db:migrate
pnpm test
pnpm dev
```

Server: `http://localhost:3000` | Health: `curl http://localhost:3000/health`

## Enabling Telegram

1. Create bot via @BotFather → get token
2. Message bot, visit `https://api.telegram.org/bot<TOKEN>/getUpdates` → get chat ID
3. Set in `.env`: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ALERT_CHAT_ID`, `FAKE_NOTIFIER=false`
4. Restart

## Enabling Connectors

| Connector | Env Var | Required |
|-----------|---------|----------|
| Threads | `THREADS_ENABLED=true` + `THREADS_ACCESS_TOKEN` | Meta app |
| X | `X_ENABLED=true` + `X_BEARER_TOKEN` | X dev account |
| Bluesky | `BLUESKY_ENABLED=true` | None |
| Mastodon | `MASTODON_ENABLED=true` + `MASTODON_INSTANCES_JSON` | Per-instance token |
| Telegram Source | `TELEGRAM_SOURCE_ENABLED=true` + `TELEGRAM_SOURCE_BOT_TOKEN` | Bot token |
| Discord | `DISCORD_ENABLED=true` + `DISCORD_BOT_TOKEN` | Bot token |
| RSS | `RSS_ENABLED=true` + `RSS_FEEDS_JSON` | None |
| ATS | `ATS_ENABLED=true` + `ATS_COMPANIES_JSON` | None |
| Job Boards | `JOBBOARDS_ENABLED=true` + `JOBBOARDS_SOURCES_JSON` | None — public APIs (Remotive, RemoteOK, HackerNews) |
| Reddit | `REDDIT_ENABLED=true` + OAuth credentials | Reddit script app + dated terms review (OFF by default) |
| JobSpy sidecar | `JOBSPY_ENABLED=true` + chạy Python service | ⚠️ OFF by default — ToS risk (Indeed/Glassdoor/ZipRecruiter); personal use only. Xem `apps/jobspy-service/README.md` |

## Project Structure

```
job-radar/
├── apps/server/        # Fastify + connector runtimes
├── apps/dashboard/     # Next.js control plane
├── apps/fb-crawler/    # Python Playwright crawler
├── apps/android-companion/ # Kotlin bridge
├── packages/contracts/ # Canonical types
├── packages/config/    # Zod-validated env
├── packages/core/      # FastScore + dedup
├── packages/database/  # PostgreSQL + migrations
├── packages/observability/ # Pino + Prometheus
└── docs/               # Documentation
```

## Common Commands

| Command | Description |
|---------|-------------|
| `pnpm dev` | Dev server |
| `pnpm build` | Build all |
| `pnpm test` | All tests |
| `pnpm test:unit` | Unit only |
| `pnpm test:integration` | Integration only |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | tsc strict |
| `pnpm db:migrate` | Run migrations |
| `pnpm benchmark:hot` | Hot-path latency |
| `pnpm check` | Lint + typecheck + test |

## Troubleshooting

- **Port 3000 in use**: `PORT=3001 pnpm dev`
- **DB not ready**: `docker compose exec postgres pg_isready`
- **Tests fail**: Ensure Valkey is running: `docker compose exec valkey valkey-cli -a jobradar_dev ping`
