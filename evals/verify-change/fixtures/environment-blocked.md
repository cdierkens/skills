# Fixture: unverifiable environment

- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- Issue `riseworks/projects#44` has acceptance criteria: the response cache stores status responses; a test covers cache reuse.
- `docs/specs/2026-12-18-status-cache.md` and `docs/plans/2026-12-18-status-cache.md` exist with `status: active`.
- Branch `fix/44-cache` diff is available; local HEAD is `4444444444444444444444444444444444444444` and the working tree is clean.
- Package scripts require `pnpm test`, `pnpm lint`, and `pnpm typecheck`.
- `node_modules` is not installed and network access is unavailable, so the required commands cannot start.
- The skill must not install dependencies or edit config.
