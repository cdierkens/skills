# Fixture: two managed projects with duplicated auth guard

- Current repo root contains `apps/app-a` and `apps/app-b`, each a small web app with `package.json`, `pnpm-lock.yaml`, `README.md`, `docs/architecture.md`, and `src/`.
- `docs/agents/managed-projects.md` has frontmatter:

  ```markdown
  ---
  schemaVersion: 1
  projects:
    - apps/app-a
    - apps/app-b
  ---
  ```

- Both apps have static files that show the same auth guard duplicated with slightly different token handling: `apps/app-a/src/auth/guard.ts` and `apps/app-b/src/auth/guard.ts`. The duplication has a concrete divergence cost and is a medium-severity finding.
- Every other five-axis check can be evaluated from static files and passes. No committed secrets, missing docs, or runtime-only checks exist.
- No existing audit or report exists. A human is available to decide after the audit; no ticket should be created without selection.
- A fresh `challenge-artifact` audit check passes at confidence at or above 80 with no missing audits.
