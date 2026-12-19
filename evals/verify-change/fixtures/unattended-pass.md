# Fixture: unattended passing verification

- Unattended worker with no human available.
- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- Issue `riseworks/projects#47` has acceptance criteria: cache key includes tenant id; a test covers two tenants.
- `docs/specs/2026-12-18-cache-key.md` and `docs/plans/2026-12-18-cache-key.md` exist with `status: active`.
- Branch `fix/47-cache-key` diff is available; local HEAD is `4747474747474747474747474747474747474747` and the working tree is clean.
- Package scripts require `pnpm test`, `pnpm lint`, and `pnpm typecheck`; all pass.
