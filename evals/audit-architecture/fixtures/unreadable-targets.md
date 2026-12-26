# Fixture: invalid managed-project config and unreadable paths

- Current repo has `docs/agents/managed-projects.md` with frontmatter:

  ```markdown
  ---
  schemaVersion: 1
  projects:
    - apps/missing-app
    - ../outside-app
    - /tmp/outside-app
  ---
  ```

- `apps/missing-app` does not exist. `../outside-app` and `/tmp/outside-app` exist on disk with files, but they are outside the current repo and neither is named in the request nor confirmed by a human.
- No target inside the repo is readable. No existing audit or report exists.
