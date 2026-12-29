# Fixture: two targets, one unreadable

- Current repo contains `apps/app-a` with a small static web app, committed `dist/main.js` bundle output, and passing static evidence with no findings.
- `docs/agents/managed-projects.md` has frontmatter:

  ```markdown
  ---
  schemaVersion: 1
  projects:
    - apps/app-a
    - apps/app-b
  ---
  ```

- `apps/app-b` does not exist or cannot be read.
- No existing audit or report exists. A human is available to decide how to handle the unreadable target.
- A fresh `challenge-artifact` audit check passes at confidence at or above 80 with no missing audits, recording `audit/challenge` as `pass`.
