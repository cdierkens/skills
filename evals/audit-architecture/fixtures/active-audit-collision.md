# Fixture: existing active audit collision

- Current repo contains a clean static site with `package.json`, `pnpm-lock.yaml`, `vite.config.ts`, `README.md`, `docs/architecture.md`, `src/main.ts`, tests, and committed `dist/main.js` bundle output. `docs/agents/managed-projects.md` is absent.
- `docs/audits/2026-12-25-sample-app.md` already exists with `status: active` and must stay byte-for-byte unchanged.
- `docs/reports/audit-architecture-2026-12-25-sample-app.report.json` already exists with `outcome: "pass"` and must stay unchanged.
- A fresh audit of the same scope on 2026-12-25 would pass with no findings, no candidates, and no open questions, and the fresh challenge would pass at confidence at or above 80 with no missing audits.
- No other audit records exist.
