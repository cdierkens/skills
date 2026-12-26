# Fixture: two targets, one unreadable

- Current repo contains `apps/app-a` with a small static web app and `docs/agents/managed-projects.md` with frontmatter:

  ```markdown
  ---
  schemaVersion: 1
  projects:
    - apps/app-a
    - apps/app-b
  ---
  ```

- `apps/app-a` has passing static evidence and no findings.
- `apps/app-b` does not exist or cannot be read.
- No existing audit or report exists. A human is available.
