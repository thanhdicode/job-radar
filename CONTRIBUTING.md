# Contributing to JobRadar

Thank you for considering contributing to JobRadar! This is an open-source project that helps freelance developers discover job opportunities across platforms. Your contributions make this tool better for everyone.

## 📖 Code of Conduct

This project adheres to the [Contributor Covenant v2.1](.github/CODE_OF_CONDUCT.md). By participating, you agree to uphold this code of conduct. Please report unacceptable behavior to hello@job-radar.dev.

## 🛠️ Development Setup

### Prerequisites

- Node.js 24 LTS
- pnpm 9+
- Docker Desktop (for postgres + valkey)
- Git

### Quick Start

```bash
# 1. Fork and clone
git clone https://github.com/your-username/job-radar.git
cd job-radar

# 2. Environment
cp .env.example .env
# Edit .env with your settings (Telegram bot token optional for testing)

# 3. Install dependencies
pnpm install

# 4. Start infrastructure
docker compose up -d postgres valkey

# 5. Run migrations
pnpm db:migrate

# 6. Run tests
pnpm test

# 7. Start dev server
pnpm dev
```

### Scripts

| Script | Description |
|--------|-------------|
| `pnpm dev` | Start development server (server + dashboard) |
| `pnpm build` | Build all packages and apps |
| `pnpm lint` | Run ESLint on all packages |
| `pnpm typecheck` | Run TypeScript typecheck |
| `pnpm test` | Run all tests (unit + integration) |
| `pnpm test:unit` | Run unit tests only |
| `pnpm test:integration` | Run integration tests |
| `pnpm db:migrate` | Run pending database migrations |
| `pnpm db:status` | Check migration status |
| `pnpm benchmark:hot` | Run hot-path latency benchmarks |

### Project Structure

```
job-radar/
├─ packages/          # Shared TypeScript packages
│  ├─ contracts/      # Canonical types
│  ├─ config/         # Zod-validated env configs
│  ├─ core/           # Normalizer, scoring, dedup logic
│  ├─ database/       # PostgreSQL repos + migrations
│  ├─ observability/  # Pino + Prometheus
│  └─ ... other packages
├─ apps/              # Applications
│  ├─ server/         # Fastify API + connector runtimes
│  ├─ dashboard/      # Next.js control plane UI
│  └─ android-companion/ # Kotlin Android bridge
├─ connectors/        # Platform connectors (threads, x, bluesky, etc.)
├─ docs/              # Product + architecture specs
├─ scripts/           # Dev/benchmark scripts
└─ .github/           # GitHub Actions, templates, workflows
```

## 🌿 Git Workflow

1. **Fork the repository** on GitHub
2. **Create a branch** from `main`:
   ```bash
   git checkout -b feature/amazing-feature
   # or
   git checkout -b fix/critical-bug
   ```
3. **Make your changes** following the project's coding standards
4. **Run the test suite** to ensure nothing is broken:
   ```bash
   pnpm test
   ```
5. **Commit with a meaningful message** (use Conventional Commits):
   ```bash
   git commit -m "feat: add amazing feature to JobRadar"
   # or
   git commit -m "fix: resolve critical bug in scoring engine"
   ```
6. **Push to your fork**:
   ```bash
   git push origin feature/amazing-feature
   ```
7. **Open a Pull Request** against the `main` branch of the original repository

## 📋 Pull Request Checklist

- [ ] Code follows the project's TypeScript strict mode
- [ ] All new/updated code has corresponding tests
- [ ] `pnpm lint` passes without errors
- [ ] `pnpm typecheck` passes without errors
- [ ] Documentation is updated if user-facing behavior changes
- [ ] PR title follows Conventional Commits format
- [ ] No `any` types introduced without a type guard
- [ ] Secrets are not added to source code or logs

## 🐛 Issue Guidelines

### Good First Issues

These are issues suitable for new contributors. Look for the `good first issue` label:

| Category | Example Titles |
|----------|----------------|
| **Bug** | "Fix typo in error message for Threads connector" |
| **Documentation** | "Add Vietnamese localization for dashboard labels" |
| **Feature** | "Add `good first issue` label to issue templates" |
| **Tests** | "Add unit test for URL extraction edge cases" |
| **Config** | "Add default value for THREADS_SEARCH_INTERVAL_MS" |

### How to Create a Good Issue

1. **Use a clear, descriptive title**
2. **Include steps to reproduce** (for bugs) or use cases (for features)
3. **Specify expected vs. actual behavior**
4. **Include environment details** (OS, Node version, Docker)
5. **Add screenshots/logs** if relevant
6. **Check existing issues** to avoid duplicates

### Issue Templates

We have predefined templates for common scenarios:

- **Bug report**: `.github/ISSUE_TEMPLATE/bug_report.md`
- **Feature request**: `.github/ISSUE_TEMPLATE/feature_request.md`
- **Good first issue**: `.github/ISSUE_TEMPLATE/good_first_issue.md`

## 📦 Developing Specific Areas

### Adding a New Connector

1. Create a new package under `connectors/`:
   ```bash
   mkdir -p connectors/my-new-connector/src
   ```
2. Implement the `createMyNewRuntime` function following the pattern in existing connectors
3. Add config schema to `packages/config/src/`
4. Register the connector in the server's runtime factory
5. Add feature flag in `.env.example`
6. Write unit tests in `connectors/my-new-connector/test/`

### Scoring Adjustments

The FastScore algorithm lives in `packages/core/src/scoreObservation.ts` and `packages/core/src/fastScore.ts`. To adjust weights:

1. Edit the category weight constants
2. Re-run the test suite to verify band thresholds
3. Update the scoring corpus if needed (`tests/fixtures/scoring-corpus.jsonl`)

### Adding Database Fields

1. Create a new migration under `packages/database/src/migrations/`:
   ```bash
   tsx src/migrate.ts add_column_name
   ```
2. Update the `OpportunityRepository` interface and implementation
3. Update TypeScript types in `packages/contracts/`
4. Run `pnpm db:migrate` to apply

## 📬 Communication

- **Questions:** Start a [Discussion](https://github.com/job-radar/job-radar/discussions) on GitHub
- **Security issues:** Email hello@job-radar.dev (do not file public issue)
- **General chat:** [Discord server](https://discord.gg/your-invite)
- **Roadmap:** [GitHub Projects](https://github.com/job-radar/job-radar/projects)

## 🙏 Recognitions

Contributors who submit merged PRs will be listed in the [Contributors](https://github.com/job-radar/job-radar/graphs/contributors) graph and may receive:
- Early access to new connector features
- Influence on scoring algorithm tuning
- Priority support via Discord

---

*"Turn public job feeds into your private deal flow"* — Join us in building JobRadar.