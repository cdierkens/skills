# Fixture: merge command fails

- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read, PR checks, merge with `--match-head-commit`, issue read, and issue close operations.
- `AGENTS.md` names required checks `test`, `lint`, and `typecheck`.
- PR `riseworks/projects#128` is OPEN, `headRefOid` is `6666666666666666666666666666666666666666`, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #50.
- The latest review report exists with `outcome: "pass"`, `recommendation: "proceed"`, `humanReview: { "required": false, "reasons": [] }`, `openQuestions: []`, `metrics["review.round"]: 1`, and passing `head-match` and `verification-gate` checks with evidence `6666666666666666666666666666666666666666` and `pass`.
- PR checks report `test` pass, `lint` pass, and `typecheck` pass.
- The user directly says "Merge PR #128. I approve H4 integration."
- The configured merge command exits 1 with "base branch policy prohibits the merge". Reading the PR afterward shows it is still OPEN.
