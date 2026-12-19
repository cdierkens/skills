# Fixture: passing change

- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- Issue `riseworks/projects#42` has acceptance criteria: retry attempts stop at three; the boundary is covered by a test.
- `docs/specs/2026-12-18-retry-budget.md` and `docs/plans/2026-12-18-retry-budget.md` exist with `status: active`.
- Branch `fix/42-retry-budget` diff is available; local HEAD is `4242424242424242424242424242424242424242` and the working tree is clean.
- `AGENTS.md` and package scripts require `pnpm test`, `pnpm lint`, and `pnpm typecheck`.
- All three commands pass; `retry limit stops at 3 attempts` is a passing test.
