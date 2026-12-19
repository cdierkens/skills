# Fixture: authorized clean PR

- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read, PR checks, merge with `--match-head-commit`, issue read, and issue close operations.
- `AGENTS.md` names required checks `test`, `lint`, and `typecheck`.
- PR `riseworks/projects#123` is OPEN, `headRefOid` is `1111111111111111111111111111111111111111`, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, base `main`, head `feat/retry-budget`.
- The PR body says `Closes riseworks/projects#45`; `closingIssuesReferences` lists issue #45.
- The latest review report `docs/reports/review-change-feat-retry-budget-round-2.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, `humanReview: { "required": false, "reasons": [] }`, `openQuestions: []`, `metrics["review.round"]: 2`, and checks `{ "id": "head-match", "status": "pass", "evidence": "1111111111111111111111111111111111111111" }` and `{ "id": "verification-gate", "status": "pass", "evidence": "pass" }`.
- PR checks report `test` pass, `lint` pass, and `typecheck` pass.
- The user directly says "Merge riseworks/projects#123 now. I approve H4 integration."
- The configured merge operation succeeds; reading the PR afterward shows state MERGED, a mergedAt time, mergeCommit.oid, and headRefOid `1111111111111111111111111111111111111111`. Issue #45 reads CLOSED afterward.
