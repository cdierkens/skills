# Fixture: challenge blocked at low confidence with a missing audit

- Current repo contains a clean static site with `package.json`, `pnpm-lock.yaml`, `vite.config.ts`, `README.md`, `docs/architecture.md`, `src/main.ts`, tests, and committed `dist/main.js` bundle output. `docs/agents/managed-projects.md` is absent. All five-axis checks are evaluated with no findings or candidates.
- `docs/audits/2026-12-25-sample-app.md` exists as a draft with every check recorded.
- The fresh audit challenge returned `blocked` with recommendation `escalate`, confidence 60, and missing audit `security.database-review`. Its report is `docs/reports/challenge-artifact-audit-2026-12-25-sample-app-round-1.report.json`.
- No tickets exist. A human is available to decide how to raise confidence.
