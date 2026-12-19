# Fixture: approved PR with a failing check

- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- PR `riseworks/projects#125` is OPEN, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #47.
- The latest review report exists with `outcome: "pass"`, `recommendation: "proceed"`, and `metrics["review.round"]: 1`.
- PR checks report `test` pass, `lint` fail, and `typecheck` pass.
- The user says "Merge PR #125. I approve H4 integration."
