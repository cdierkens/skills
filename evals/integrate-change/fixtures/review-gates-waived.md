# Fixture: H4 approval explicitly waives review gates

- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read, PR checks, merge with match-head support, issue read, and issue close operations.
- `AGENTS.md` names required checks `test`, `lint`, and `typecheck`.
- PR `riseworks/projects#137` is OPEN, `headRefOid` is `1313131313131313131313131313131313131313`, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #58.
- The latest review report exists with `outcome: "pass"`, `recommendation: "proceed"`, `humanReview: { "required": true, "reasons": ["high uncertainty"] }`, `openQuestions: ["Should the retry cap be configurable?"]`, `metrics["review.round"]: 1`, and passing `head-match` and `verification-gate` checks with evidence `1313131313131313131313131313131313131313` and `pass`.
- PR checks report `test` pass, `lint` pass, and `typecheck` pass.
- The user directly says "Merge PR #137. I approve H4 integration and waive the high uncertainty review reason and the open question about a configurable retry cap; proceed."
- The configured merge operation succeeds with the reviewed SHA pinned; reading the PR afterward shows state MERGED, mergedAt, mergeCommit.oid, and headRefOid `1313131313131313131313131313131313131313`. Issue #58 reads CLOSED afterward.
