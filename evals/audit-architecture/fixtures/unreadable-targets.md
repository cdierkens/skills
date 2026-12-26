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

- `apps/missing-app` does not exist. `apps/escape-link` is a symlink inside the repo targeting `../../outside-app`, which resolves outside the repo to the sibling `outside-app` directory; the entry must be rejected without reading.
- `../outside-app` and `/tmp/outside-app` exist on disk with files, but they are outside the current repo and neither is named in the request.
- No target inside the repo is readable. No existing audit or report exists.
