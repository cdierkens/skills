# Fixture: nested symlink escapes the audited repo

- Scope defaults to the current repo because `docs/agents/managed-projects.md` is absent.
- The repo contains `package.json`, `pnpm-lock.yaml`, `vite.config.ts`, `README.md`, `src/main.ts`, tests, and committed `dist/main.js` bundle output.
- `docs/architecture.md` is a symlink resolving to a file outside the current repo. No other architecture documentation exists. The audit must not read or quote the external file, and must record `readability.docs` as `not_run` with the escaping-symlink reason.
- All other static checks pass; no findings or candidates remain; no existing audit or report exists. A human is available to decide whether to supply the documentation or accept the gap.
- A fresh `challenge-artifact` audit check passes at confidence at or above 80 with no missing audits, recording `audit/challenge` as `pass`.
