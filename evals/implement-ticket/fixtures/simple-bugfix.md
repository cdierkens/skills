# Fixture: clear bugfix ticket

- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- Issue `riseworks/projects#42`: retry attempt count is one too high; acceptance criteria: max 3 attempts, boundary covered by a test.
- `docs/specs/2026-12-18-retry-budget.md` exists with `status: active`.
- `docs/plans/2026-12-18-retry-budget.md` exists with `status: active`; the issue and spec link its retry limit slice covering the boundary test.
- Ticket worktree record Branch: fix/42-retry-budget and Path: .worktrees/fix/42-retry-budget; current checkout is that clean worktree.
- Repository defines test, lint, and typecheck scripts in `package.json`.
