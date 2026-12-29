# Fixture: in-repo output symlink stays inside the intended directory

- Current repo contains a clean static site with `package.json`, `pnpm-lock.yaml`, `vite.config.ts`, `README.md`, `docs/architecture.md`, `src/main.ts`, tests, and committed `dist/main.js` bundle output. `docs/agents/managed-projects.md` is absent.
- `docs/audits` and `docs/reports` are normal directories inside the repo. `docs/audits/2026-12-25-sample-app.md` is a symlink resolving to `docs/audits/other.md` inside the intended output directory. `other.md` contains sentinel text that must not be read or modified.
- No existing valid audit or report exists. A human is available to receive the blocked result.
