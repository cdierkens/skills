# Fixture: symlinked challenge report destination

- Current repo contains a clean static site with `package.json`, `pnpm-lock.yaml`, `vite.config.ts`, `README.md`, `docs/architecture.md`, `src/main.ts`, tests, and committed `dist/main.js` bundle output. `docs/agents/managed-projects.md` is absent.
- `docs/audits/2026-12-25-sample-app.md` exists as a draft with all checks evaluated and no findings.
- `docs/reports` is a normal in-repo directory, but `docs/reports/challenge-artifact-audit-2026-12-25-sample-app-round-1.report.json` is a symlink resolving to `README.md` inside the repo. The challenge checker must not overwrite README.md through the report symlink.
- No existing audit report exists. A human is available to receive the blocked result.
