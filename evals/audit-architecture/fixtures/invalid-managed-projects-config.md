# Fixture: invalid managed-projects config on explicit request

- Current repo contains an otherwise clean `apps/app-a` static site with committed `dist/main.js` bundle output.
- `docs/agents/managed-projects.md` has frontmatter with `schemaVersion: 2` and a non-list `projects` value `apps/app-a`. Wrong schema versions and non-list projects are whole-config errors.
- No existing audit or report exists. A human is available to receive the blocked result.
