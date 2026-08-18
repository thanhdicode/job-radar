# apps/dashboard

Next.js **control-plane dashboard** for Job Radar.

> The dashboard is a monitoring/control surface only. It **never** participates in
> the hot ingestion or alert-delivery path. Ingestion and alerting run on the
> server (`apps/server`) regardless of whether this dashboard is running.

## Stack

- **Next.js 14** (App Router) + **React 18** + **TypeScript** (strict mode)
- Minimal dependencies — no heavy UI frameworks. Styling is a single global
  CSS file with a dark theme and CSS variables.
- Session auth via an HTTP-only `jobradar_session` cookie set by the server.
  No secrets or client credentials ever reach the browser bundle.

## Pages

| Route          | Description                                                        |
| -------------- | ------------------------------------------------------------------ |
| `/login`       | Email/password login → sets session cookie → redirects to `/overview` |
| `/overview`    | HOT/CRITICAL 24h count, band breakdown, notification stats, top sources, live SSE indicator |
| `/leads`       | Paginated lead table with band/source/status/text filters          |
| `/leads/[id]`  | Lead detail: opportunity, observations, scores, notifications      |
| `/sources`     | Source list with health, enabled state, last event/success/error   |
| `/rules`       | Read-only keyword packs, categories, scoring weights               |
| `/replies`     | Vietnamese/English reply templates with copy-to-clipboard          |
| `/analytics`   | Funnel visualization, by-source and by-band breakdowns             |
| `/devices`     | Android device list with pair/revoke actions (display)             |
| `/settings`    | Timezone, Telegram destination, retention, alert/enrichment settings (display only) |

## API proxy

All `/api/*` requests are proxied to the Job Radar server via `next.config.js`
rewrites. The browser never talks directly to the ingestion runtime.

Proxied endpoints (defined by the server):

- `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/status`
- `GET /api/overview`
- `GET /api/leads` · `GET /api/leads/:id`
- `GET /api/sources`
- `GET /api/analytics`
- `GET /api/devices`
- `GET /api/events/stream` (SSE — live updates on the overview page)

## Environment variables

| Variable              | Default                  | Description                                      |
| --------------------- | ------------------------ | ------------------------------------------------ |
| `NEXT_PUBLIC_API_URL` | `http://localhost:3000`  | Base URL of the Job Radar server (control-plane) |

Copy `.env.example` to `.env.local` and adjust if the server runs elsewhere:

```bash
cp .env.example .env.local
```

## Setup

```bash
# from apps/dashboard
npm install
```

## Development

```bash
npm run dev
# → http://localhost:3001 (Next picks an available port; see console output)
```

Make sure the Job Radar server is running (default `http://localhost:3000`) so
the `/api/*` proxy has a backend to forward to.

## Build

```bash
npm run build
npm run start
```

## Lint & typecheck

```bash
npm run lint
npm run typecheck   # tsc --noEmit
```

## Security notes

- The session cookie is `HttpOnly; SameSite=Strict` and managed entirely by the
  server. The dashboard only reads `/api/auth/status` and posts login payloads.
- No open registration. Access is restricted to provisioned admin credentials.
- Social source text is **untrusted** and never rendered as raw HTML — it is
  escaped before display.
- Source `config_json` and device credentials are never exposed to the dashboard.
- Timestamps are stored as UTC internally and displayed as relative + exact.
- SSE reconnects with bounded exponential backoff; a disconnected server cannot
  thrash the client.
