# JobRadar

**Real-time opportunity intelligence engine.** Detects freelance job posts across platforms, scores relevance deterministically in milliseconds, deduplicates, and delivers actionable leads to Telegram — with sub-250ms P50 internal alert latency.

![GitHub stats](https://img.shields.io/github/stars/job-radar/job-radar?style=for-the-badge&color=00D4FF&label=stars&link=https://github.com/job-radar/job-radar)
![GitHub forks](https://img.shields.io/github/forks/job-radar/job-radar?style=for-the-badge&color=FF6B35&label=forks)
![GitHub license](https://img.shields.io/github/license/job-radar/job-radar?style=for-the-badge&color=0B1220)
![GitHub top language](https://img.shields.io/github/top_language/job-radar/job-radar?style=for-the-badge&color=00D4FF)
![GitHub repo size](https://img.shields.io/github/repo-size/job-radar/job-radar?style=for-the-badge&color=0B1220)

[![Discord](https://img.shields.io/badge/discord-community-7289DA?style=for-the-badge)](https://discord.gg/TBD)
[![GitHub Discussions](https://img.shields.io/badge/discussions-enabled-7057FF?style=for-the-badge)](https://github.com/job-radar/job-radar/discussions)
[![Contributing](https://img.shields.io/badge/contributions-welcome-00D4FF?style=for-the-badge)](CONTRIBUTING.md)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen?style=for-the-badge)](https://github.com/job-radar/job-radar/pulls)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-00D4FF?style=for-the-badge)](https://www.typescriptlang.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-00D4FF?style=for-the-badge)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/maintained%20with%20Love-ff69b4?style=for-the-badge)](https://github.com/job-radar/job-radar)

---

## 🚀 One-Liner

> **JobRadar turns public job feeds into your private deal flow** — deterministic scoring, zero-LLM hot path, Telegram alerts in <750ms.


---

## 📑 Table of Contents

- [Features](#-features)
- [Architecture](#-architecture-critical-path)
- [Tech Stack](#-tech-stack)
- [Quick Start](#-quick-start)
- [Documentation](#-documentation)
- [Live Demo](#-live-demo)
- [Contributing](#-contributing)
- [Release Process](#-release-process)
- [Security](#-security)
- [License](#-license)

---

## ✨ Features

| Feature | Description |
|---------|-------------|
| **Multi-platform** | Threads, X (filtered stream), Bluesky, Mastodon, Discord, Facebook (Android + Browser crawler), RSS, Telegram communities, ATS job boards (Greenhouse, Lever, Ashby), public job boards (Remotive, RemoteOK, HackerNews), Reddit (official API, flag-gated) |
| **Deterministic scoring** | FastScore P95 < 10ms — keyword weights, hard-negative suppression, buyer-intent detection |
| **Exact + near-dup dedup** | SHA-256 fingerprints, concurrent idempotency guarantee; near-dup (simhash) coming in v1.2.0 |
| **Transactional persistence** | PostgreSQL ON CONFLICT guarantees exactly-once observation + notification intent |
| **Telegram action UX** | OPEN POST · COPY REPLY · SAVE · NOT RELEVANT · CONTACTED |
| **Async enrichment** | Never delays first alert; provider abstraction with cost/timeout controls |
| **Full observability** | Prometheus metrics with SLO buckets (P50 ≤ 250ms, P95 ≤ 750ms, P99 ≤ 2000ms) |
| **Security-first** | No secrets in logs; Keystore Android credentials; SSRF controls; least-privilege scopes |
| **Config-driven** | Zod-validated env; feature flags per-connector; fail-fast on missing required vars |

---

## 🏗️ Architecture (Critical Path)

```text
Connector → normalizeEvent → fastScore → dedup → processOpportunity (DB tx) → Telegram dispatch
                                                          ↓
                                                   async enrichment (post-alert)
```

**Key SLOs:**
- **P50 ≤ 250 ms** — `connector_received_at` to Telegram acceptance
- **P95 ≤ 750 ms** — same path
- **P99 ≤ 2,000 ms** — same path
- **FastScore P95 < 10 ms** — ordinary text on reference VPS

**No external LLM before alert.** No dashboard calls. No multiple BullMQ round-trips.

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|------------|
| **Runtime** | Node.js 24 LTS |
| **Language** | TypeScript strict |
| **Web Framework** | Fastify v5 (server), Next.js 14 (dashboard) |
| **Schema Validation** | Zod v4 |
| **HTTP Client** | native fetch / Undici |
| **Database** | PostgreSQL 18 + Valkey 8 |
| **Queue** | BullMQ v5.21+ |
| **Telegram Bot** | grammY v1.30+ |
| **Observability** | Pino JSON logs, Prometheus metrics |
| **Testing** | Vitest v3 |
| **Monorepo** | pnpm workspace |

---

## 🚀 Quick Start

```bash
# 1. Clone
git clone https://github.com/job-radar/job-radar.git
cd job-radar

# 2. Environment
cp .env.example .env
# Edit .env — add your Telegram bot token, DB/Valkey URLs

# 3. Infra
docker compose up -d postgres valkey

# 4. Install + migrate
pnpm install
pnpm db:migrate

```bash
# 5. Test
 pnpm test
```

# 6. Dev
pnpm dev
```

**Telegram test bot:** Set `TELEGRAM_BOT_TOKEN` + start a bot via @BotFather. Use `FAKE_NOTIFIER=true` for unit tests only.

---

## 📖 Documentation

| Guide | Link |
|-------|------|
| **Getting Started** | [docs/getting-started.md](docs/getting-started.md) |
| **Architecture** | [docs/architecture.md](docs/architecture.md) |
| **Connectors** | [docs/connectors.md](docs/connectors.md) |
| **Scoring System** | [docs/scoring.md](docs/scoring.md) |
| **Contributing** | [CONTRIBUTING.md](CONTRIBUTING.md) |
| **Code of Conduct** | [CODE_OF_CONDUCT.md](.github/CODE_OF_CONDUCT.md) |
| **API Reference** | [API docs](https://job-radar.dev/api) |
| **Roadmap** | [GitHub Projects](https://github.com/job-radar/job-radar/projects) |

---

## 🐳 Docker Compose

```bash
docker compose up -d postgres valkey
```

---

## 🐙 GitHub Topics

`job-scraping` `lead-generation` `react` `typescript` `nodejs` `fastify` `postgresql` `telegram-bot` `bullmq` `prometheus` `observability` `distributed-systems` `opportunity-intelligence`

---

## 📈 Status Badges (Generated)

| Badge | Description |
|-------|-------------|
| **Build** | GitHub Actions CI |
| **Coverage** | Code coverage threshold |
| **Typecheck** | tsc strict mode |
| **License** | MIT |
| **Language** | TypeScript |
| **Stars** | GitHub star count |
| **Forks** | GitHub fork count |

---

## 🐳 Live Demo

🌐 **Try it now:** [job-radar.vercel.app](https://job-radar.vercel.app) *(demo with synthetic data — shows lead ingestion → score → Telegram mock alert)*

> Demo shows: Vietnamese buyer-intent post → FastScore CRITICAL → normalized observation → Telegram alert with OPEN/COPY/SAVE actions.

*(Deployed on Vercel from `apps/dashboard` with mock data — read-only, no real connectors.)*

---

## 🤝 Contributing

We love contributions! See **[CONTRIBUTING.md](CONTRIBUTING.md)** for:

- Fork → branch → PR workflow
- Commit message convention (Conventional Commits)
- Local dev setup & test commands
- Good first issues label
- Code review process

### Good First Issues

| # | Title | Area |
|---|-------|------|
| #1 | Add TypeScript strict review for config schemas | config |
| #2 | Add benchmark results to README performance section | scripts |
| #3 | Write "Building JobRadar" blog post outline | docs |
| #4 | Add Docker Compose docs for Android bridge | docs |
| #5 | Improve error messages in notification dispatcher | core |
| ... | ... | ... |

See full list: [Issues · good first issue](https://github.com/job-radar/job-radar/labels/good%20first%20issue)

---

## 📜 Release Process

We use **semantic-release** with automated `CHANGELOG.md` generation.

| Version | Meaning |
|---------|---------|
| `v1.0.0` | Initial open-source release; multi-platform connectors; FastScore scoring; transactional idempotency; Telegram sandbox |
| `v1.1.0` | ATS API connector (Greenhouse, Lever, Ashby) + RSS connector improvements |
| `v1.2.0` | Scoring feedback loop + near-duplicate detection |
| `v2.0.0` | Multi-region deployment + SaaS extensions |

Current release: **`v1.0.0`** — "Initial Open-Source Release: Multi-Platform Opportunity Intelligence."

---

## 📧 Contact

- **Twitter/X:** [@job_radar_dev](https://x.com/job_radar_dev)
- **Email:** hello@job-radar.dev
- **GitHub:** [@job-radar](https://github.com/job-radar)

---
## 🔒 Security

Security is a first-class concern in JobRadar:

- **No hardcoded secrets** — all credentials via environment variables
- **Log redaction** — Pino automatically redacts sensitive values
- **SSRF controls** — Allowed host lists per connector
- **Rate limiting** — Per-connector adaptive rate limiting
- **Input validation** — Zod strict schemas at all boundaries
- **Android Keystore** — Hardware-backed credential storage

See [SECURITY.md](SECURITY.md) for full security architecture and vulnerability reporting.

---

## 🙏 Sponsors

Special thanks to our sponsors who make JobRadar possible:

<a href="https://github.com/sponsors/job-radar"><img src="https://img.shields.io/badge/Sponsor%20on%20GitHub-ff69b4?style=for-the-badge&logo=github-sponsors&logoColor=white" /></a>

---

## 📄 License

**MIT** License — see [LICENSE](LICENSE) for details.

> Copyright (c) 2024-2026 JobRadar Contributors. Built with TypeScript, Fastify, PostgreSQL, Valkey, and grammY.

---

## 🌟 Star History

[![Star History](https://api.star-history.com/svg?repos=job-radar/job-radar&type=Timeline)](https://star-history.com/#job-radar/job-radar)

---

*Built with ❤️ for the freelance developer community. "Turn public job feeds into your private deal flow."*