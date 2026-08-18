---
name: Pull Request Template
about: Template for submitting pull requests to JobRadar
title: "[PR] "
labels: ['pr', 'triage']
assignees: ''
---

## 🎉 Thank you for contributing!

Please take a moment to fill out the following sections. New contributors are always welcome!

### 📦 Changes Summary

**What does this PR do?**
_(A clear description of the changes - bug fix, feature, docs, refactor, etc.)_

### 🔍 Issue Addressed

**Closes #** _(Link to the issue this PR addresses, or write "none if no related issue")_

### 🧪 Testing

**How has this been tested?**
- [ ] `pnpm test` passes
- [ ] `pnpm lint` passes
- [ ] `pnpm typecheck` passes
- [ ] New unit tests written for new functionality
- [ ] Manual testing performed

**Test commands run:**
```bash
pnpm test
pnpm lint
pnpm typecheck
```

### 📱 Screenshots / GIFs

_(If UI changes, add screenshots or demo GIFs here)_

### 🔐 Secrets Checklist

- [ ] No secrets added to source code
- [ ] No hardcoded tokens or passwords
- [ ] Environment variables used as intended

### 📝 Additional Context

_(Any other context, motivations, or references for the reviewers)_

### ✅ Checklist (required for all PRs)

- [ ] Code follows TypeScript strict mode (no casual `any`)
- [ ] Zod schemas validate all external boundaries
- [ ] Error codes are structured machine codes + safe human messages
- [ ] No empty catch blocks
- [ ] No destructive automatic startup migration
- [ ] Source text is treated as untrusted and escaped
- [ ] All new/updated code has corresponding tests
- [ ] Documentation updated if user-facing behavior changes
- [ ] PR title follows Conventional Commits format
- [ ] No platform connector imports across boundaries
- [ ] Connector modules do not import UI code

### 📌 Conventional Commit Format

PR titles should follow the format:
```
<type>: <description>

[optional body]

[optional footer(s)]
```

**Types:**
- `feat` — new feature
- `fix` — bug fix
- `docs` — documentation changes
- `style` — formatting, missing semicolons, etc.
- `refactor` — code restructuring
- `test` — adding missing tests
- `chore` — maintenance tasks

**Example:**
```
feat: add Threads connector keyword search integration

Closes #42

- Implement official Threads keyword search API
- Add config schema validation
- Add unit tests for scoring integration
- Update README with new connector status
```