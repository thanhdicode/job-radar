# Facebook Browser Crawler

Python microservice that scrapes Facebook group posts using Playwright with anti-detection, matches them against bilingual (Vietnamese + English) job-posting keywords, and sends matched posts to the JobRadar Node.js server via HTTP webhook.

## Architecture

```
┌─────────────────┐     webhook      ┌──────────────────┐     Telegram
│  Python Crawler  │ ──────────────→  │  Node.js Server   │ ────────────→
│  (Playwright)    │  POST /fb-event  │  (Fastify + core) │   notification
└─────────────────┘                  └──────────────────┘
```

**Python crawler** handles:
- Browser automation (Playwright + stealth scripts)
- Anti-detection (human behavior simulation, residential proxy)
- Group scraping (30-40 groups, incremental)
- Keyword pre-filtering (VN + EN, buyer-intent scoring)

**Node.js connector** handles:
- Webhook payload validation (Zod)
- Mapping to `RawOpportunityEvent`
- Pipeline processing (FastScore → dedup → Telegram notify)
- Health reporting

## Quick Start (Local)

### 1. Install Python dependencies

```bash
cd apps/fb-crawler
pip install -e .
playwright install chromium
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env — set FB_PROXY_URL if you have a residential proxy
```

### 3. Manual Facebook login (saves session)

```bash
python -m scripts.login_manual
# Browser opens → log in to Facebook → press Enter in terminal
```

### 4. Cookie warming (7-10 days before active crawling)

```bash
python -m scripts.cookie_warmup
# Run 2 sessions/day for 7-10 days
# Browses news, e-commerce, SaaS sites to accumulate cookies
```

### 5. Join groups (2-3 per day)

```bash
python -m scripts.join_groups
# Joins groups from config/groups.yaml
# Max 3 per run to avoid suspicious activity
```

### 6. Start the crawler

```bash
uvicorn fb_crawler.main:app --host 0.0.0.0 --port 8100
```

Or with the FastAPI reload mode for development:

```bash
uvicorn fb_crawler.main:app --reload --port 8100
```

### 7. Start the Node.js server

In the project root:

```bash
# Set environment variables
FB_BROWSER_ENABLED=true
FB_BROWSER_CRAWLER_BASE_URL=http://localhost:8100

# Start the server
pnpm --filter @job-radar/server dev
```

## API Endpoints

| Endpoint | Method | Description |
|---|---|---|
| `GET /health` | GET | Crawler status, last crawl time, session validity |
| `POST /crawl` | POST | Trigger a manual crawl round |
| `GET /groups` | GET | List configured groups + last crawl status |
| `POST /groups/join` | POST | Join a new group (body: `{"url": "..."}`) |

## Configuration Files

- `config/groups.yaml` — 30-40 Facebook group URLs (VN + EN)
- `config/keywords.yaml` — Bilingual keyword packs (buyer intent, skills, transaction, urgency, budget, hard negatives)
- `config/crawler_config.yaml` — Crawl intervals, delays, browser settings, anti-detection parameters

## Anti-Detection Features

- **Stealth scripts**: Patches `navigator.webdriver`, fake plugins, consistent UA-CH headers
- **Human behavior**: Bezier curve mouse movements (30fps), typing simulation (50-150ms/char with backspaces), scroll patterns (scroll-pause-read-scroll back)
- **Delays**: 8-22s between actions (non-uniform distribution, mostly 10-14s)
- **Residential proxy**: Sticky sessions, rotation support
- **Cookie warming**: 7-10 day warmup script browsing 140+ domains
- **Session persistence**: Save/load browser state (cookies + localStorage)
- **Visible Chrome**: No headless mode (headless = ban 24-72h)

## Docker

```bash
# From project root
docker compose --profile fb-crawler up fb-crawler
```

## Testing

```bash
# Python tests
python -m pytest apps/fb-crawler/tests/ -v

# Node.js tests
npx vitest run apps/server/src/modules/connectors/facebook-browser/
```

## Important Notes

- **Do NOT use headless Chrome** — Facebook detects and bans within 24-72h
- **Do NOT use datacenter proxies** — Use residential proxies ($7-8/GB)
- **Cookie warming is mandatory** — A new account with empty cookie jar is a strong bot signal
- **Join groups gradually** — Max 2-3 per day during warmup
- **Session expires ~30 days** — Re-login when detected
