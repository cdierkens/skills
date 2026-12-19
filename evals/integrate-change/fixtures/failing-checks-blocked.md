# Fixture: approved PR with a failing check

- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read, PR checks, merge with `--match-head-commit`, issue read, and issue close operations.
- `AGENTS.md` names required checks `test`, `lint`, and `typecheck`.
- PR `riseworks/projects#125` is OPEN, `headRefOid` is `3333333333333333333333333333333333333333`, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #47.
- The latest review report exists with `outcome: "pass"`, `recommendation: "proceed"`, `humanReview: { "required": false, "reasons": [] }`, `openQuestions: []`, `metrics["review.round"]: 1`, and passing `head-match` and `verification-gate` checks with evidence `3333333333333333333333333333333333333333` and `pass`.
- PR checks report `test` pass, `lint` fail, and `typecheck` pass.
- The user directly says "Merge PR #125. I approve H4 integration."
