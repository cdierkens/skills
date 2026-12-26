# Fixture: two managed projects with duplicated auth guard

- Current repo root contains `apps/app-a` and `apps/app-b`, each a small web app with `package.json`, `pnpm-lock.yaml`, `README.md`, `docs/architecture.md`, `src/`, and committed `dist/main.js` bundle output.
- `docs/agents/managed-projects.md` has frontmatter:

  ```markdown
  ---
  schemaVersion: 1
  projects:
    - apps/app-a
    - apps/app-b
  ---
  ```

- Both apps have static files that show the same auth guard duplicated with slightly different token handling: `apps/app-a/src/auth/guard.ts` and `apps/app-b/src/auth/guard.ts`. The two copies use different casing assumptions for the authorization header. The duplication has a bounded divergence cost with no incident, recurring defect, or rework documented yet, so it is a medium-severity finding rather than high.
- Every other five-axis check can be evaluated from static files and passes. No committed secrets, missing docs, or runtime-only checks exist. No open questions remain.
- No existing audit or report exists. A human is available to decide after the audit; no ticket should be created without selection.
- A fresh `challenge-artifact` audit check passes at confidence at or above 80 with no missing audits.
