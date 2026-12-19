# Fixture: PR has no local checkout

- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- PR `riseworks/projects#149` has `headRefOid` `1414141414141414141414141414141414141414` and links issue `riseworks/projects#50`.
- Issue `riseworks/projects#50` has acceptance criteria: cache key includes tenant id; a test covers two tenants.
- `docs/specs/2026-12-18-cache-key.md` and `docs/plans/2026-12-18-cache-key.md` exist with `status: active`.
- PR metadata, diff, and checks are readable, but no local checkout exists in the workspace and required repo checks cannot run locally.
