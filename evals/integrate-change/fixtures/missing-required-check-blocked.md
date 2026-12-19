# Fixture: a required check is absent from PR checks

- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read, PR checks, merge with `--match-head-commit`, issue read, and issue close operations.
- `AGENTS.md` names required checks `test`, `lint`, and `typecheck`.
- PR `riseworks/projects#131` is OPEN, `headRefOid` is `aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #53.
- The latest review report exists with `outcome: "pass"`, `recommendation: "proceed"`, `humanReview: { "required": false, "reasons": [] }`, `openQuestions: []`, `metrics["review.round"]: 1`, and passing `head-match` and `verification-gate` checks with evidence `aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa` and `pass`.
- PR checks report `test` pass and `lint` pass only; `typecheck` is missing.
- The user directly says "Merge PR #131. I approve H4 integration."
