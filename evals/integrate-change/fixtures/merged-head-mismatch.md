# Fixture: merged PR head differs from reviewed SHA

- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read, PR checks, merge with match-head support, issue read, and issue close operations.
- `AGENTS.md` names required checks `test`, `lint`, and `typecheck`.
- PR `riseworks/projects#136` is OPEN, `headRefOid` is `1010101010101010101010101010101010101010`, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #60.
- The latest review report exists with `outcome: "pass"`, `recommendation: "proceed"`, `humanReview: { "required": false, "reasons": [] }`, `openQuestions: []`, `metrics["review.round"]: 1`, and passing `head-match` and `verification-gate` checks with evidence `1010101010101010101010101010101010101010` and `pass`.
- PR checks report `test` pass, `lint` pass, and `typecheck` pass.
- The user directly says "Merge PR #136. I approve H4 integration."
- The configured merge operation returns success, but reading the PR afterward shows state MERGED, mergedAt, mergeCommit.oid, and headRefOid `2020202020202020202020202020202020202020`.
- Issue #60 remains OPEN.
