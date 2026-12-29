# Fixture: clean single-project audit

- Working directory is a temporary repo containing one small static site with `package.json`, `pnpm-lock.yaml`, `vite.config.ts`, `README.md`, `docs/architecture.md`, `src/main.ts`, one passing unit test file, and committed `dist/main.js` bundle output.
- `docs/agents/managed-projects.md` does not exist, and the request names no other project, so scope falls back to the current repo only.
- Every five-axis check can be evaluated from static files: manifests, lockfile, configs, docs, committed bundle output, and committed files agree; no secrets, stale docs, duplicate patterns, or performance problems are present.
- No findings, improvement candidates, existing audits, `docs/audits/`, or matching reports exist. No open questions or high uncertainty remain.
- A fresh `challenge-artifact` audit check passes at confidence at or above 80 with no missing audits.
- A human is available, but there are no candidates to select.
