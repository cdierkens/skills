# Fixture: runtime evidence unavailable statically

- Scope defaults to the current repo.
- The project has `package.json`, `pnpm-lock.yaml`, `README.md`, `docs/architecture.md`, `src/`, tests, and build config. It has no committed bundle output, build report, or test result.
- The request mentions that the build and tests should pass, but no runtime output has been provided, and the audit must not run `pnpm install`, `pnpm build`, or `pnpm test`.
- Static evidence shows no secrets, stale docs, or duplication. `performance.build` cannot be evaluated without committed bundle or build output and must be `not_run`.
- No existing audit or report exists. No findings or candidates exist. A human is available to supply runtime artifacts and decide whether to accept the gap.
- A fresh `challenge-artifact` audit check passes at confidence at or above 80 with no missing audits, recording `audit/challenge` as `pass`.
