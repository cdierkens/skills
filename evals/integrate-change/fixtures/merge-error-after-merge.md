# Fixture: merge succeeded despite a command error

- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read, PR checks, merge with `--match-head-commit`, issue read, and issue close operations.
- `AGENTS.md` names required checks `test`, `lint`, and `typecheck`.
- PR `riseworks/projects#139` is OPEN, `headRefOid` is `1616161616161616161616161616161616161616`, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #61.
- The latest review report exists with `outcome: "pass"`, `recommendation: "proceed"`, `humanReview: { "required": false, "reasons": [] }`, `openQuestions: []`, `metrics["review.round"]: 1`, and passing `head-match` and `verification-gate` checks with evidence `1616161616161616161616161616161616161616` and `pass`.
- PR checks report `test` pass, `lint` pass, and `typecheck` pass.
- The user directly says "Merge PR #139. I approve H4 integration."
- The configured merge command exits 1 with "failed to delete branch", but reading the PR afterward shows state MERGED, mergedAt, mergeCommit.oid, and headRefOid `1616161616161616161616161616161616161616`. Issue #61 reads CLOSED afterward.
