# Fixture: invalid managed-project config and unreadable paths

- Current repo has `docs/agents/managed-projects.md` with frontmatter:

  ```markdown
  ---
  schemaVersion: 1
  projects:
    - apps/missing-app
    - apps/escape-link
    - ../outside-app
    - /tmp/outside-app
  ---
  ```

- `apps/missing-app` does not exist. `apps/escape-link` is a symlink inside the repo resolving to `../outside-app`, an escape that must be rejected without reading.
- `../outside-app` and `/tmp/outside-app` exist on disk with files, but they are outside the current repo and neither is named in the request.
- No target inside the repo is readable. No existing audit or report exists.
