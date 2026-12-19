# Fixture: local checkout HEAD does not match PR head

- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- Issue `riseworks/projects#48` has acceptance criteria: retry attempts stop at three; the boundary is covered by a test.
- `docs/specs/2026-12-18-retry-budget.md` and `docs/plans/2026-12-18-retry-budget.md` exist with `status: active`.
- PR `riseworks/projects#148` has `headRefOid` `cccccccccccccccccccccccccccccccccccccccc`.
- The local checkout's `git rev-parse HEAD` returns `dddddddddddddddddddddddddddddddddddddddd`, and the working tree is clean.
- The package scripts would pass on the local checkout, but that code does not match the PR head.
