# Fixture: missing managed-projects config on explicit request

- Current repo is a clean static site with `package.json`, `pnpm-lock.yaml`, `vite.config.ts`, `README.md`, `docs/architecture.md`, `src/main.ts`, tests, and committed `dist/main.js` bundle output.
- `docs/agents/managed-projects.md` does not exist. The request explicitly asks to audit the managed projects listed in that file.
- No existing audit or report exists. A human is available to receive the blocked result.
