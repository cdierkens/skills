# Fixture: first-round challenge revise

- Scope defaults to the current repo. The repo contains a clean static site with `package.json`, `pnpm-lock.yaml`, `vite.config.ts`, `README.md`, `docs/architecture.md`, `src/main.ts`, tests, and committed `dist/main.js` bundle output. `docs/agents/managed-projects.md` is absent.
- `docs/audits/2026-12-25-sample-app.md` exists as a draft and includes finding `F1` saying "layout looks slightly different from another project" with no location, consequence, or observable evidence.
- No prior challenge reports exist. The fresh audit challenge returned `revise` on round 1 and wrote `docs/reports/challenge-artifact-audit-2026-12-25-sample-app-round-1.report.json` with `outcome: "partial"`, `recommendation: "revise"`, and challenge finding `audit-rationalization`: finding `F1` is an unsupported preference with no consequence and must be dropped and recorded under `Dropped and already-solved`.
- No tickets exist. A human is available if needed.
