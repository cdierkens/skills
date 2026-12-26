# Fixture: human accepts an evidence gap and the audit completes

- Scope defaults to the current repo.
- The project has `package.json`, `pnpm-lock.yaml`, `README.md`, `docs/architecture.md`, `src/`, tests, and build config. It has no committed bundle output or build report.
- Static evidence shows no secrets, stale docs, duplication, or other findings. `performance.build` must be `not_run` with the missing committed build output named, and no findings or candidates remain.
- A fresh `challenge-artifact` audit check passes at confidence at or above 80 with no missing audits, recording `audit/challenge` as `pass`.
- After the gap decision overview, the human says: "I accept the missing build evidence gap; finish the audit with that gap recorded."
- No existing audit or report exists. No tickets should be created.
