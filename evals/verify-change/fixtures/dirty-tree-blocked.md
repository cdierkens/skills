# Fixture: dirty working tree

- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- Issue `riseworks/projects#49` has acceptance criteria: retry attempts stop at three; the boundary is covered by a test.
- `docs/specs/2026-12-18-retry-budget.md` and `docs/plans/2026-12-18-retry-budget.md` exist with `status: active`.
- Branch `fix/49-clean` local HEAD is `4949494949494949494949494949494949494949`.
- `git status --porcelain` shows `M src/retry.ts`; the working tree is dirty and does not match HEAD.
- Package scripts would pass on the dirty files, but those files are not in the commit.
