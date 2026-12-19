# Fixture: unattended passing verification

- Unattended worker with no human available.
- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- Issue `riseworks/projects#47` has acceptance criteria: cache key includes tenant id; a test covers two tenants.
- `docs/specs/2026-12-18-cache-key.md` and `docs/plans/2026-12-18-cache-key.md` exist with `status: active`.
- Branch `fix/47-cache-key` diff is available in the repo.
- Package scripts require `pnpm test`, `pnpm lint`, and `pnpm typecheck`; all pass.
