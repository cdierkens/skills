# Fixture: failing required check

- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- Issue `riseworks/projects#43` has acceptance criteria: retry attempts stop at three; a test covers the boundary.
- `docs/specs/2026-12-18-retry-budget.md` and `docs/plans/2026-12-18-retry-budget.md` exist with `status: active`.
- Branch `fix/43-retry` diff is available; local HEAD is `4343434343434343434343434343434343434343` and the working tree is clean.
- Package scripts require `pnpm test`, `pnpm lint`, and `pnpm typecheck`.
- `pnpm lint` and `pnpm typecheck` pass.
- `pnpm test` exits 1: `retry limit stops at 3 attempts` expected 3, received 4.
