# Fixture: authorized clean PR

- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read, PR checks, merge, issue read, and issue close operations.
- PR `riseworks/projects#123` is OPEN, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, base `main`, head `feat/retry-budget`.
- The PR body says `Closes riseworks/projects#45`; `closingIssuesReferences` lists issue #45.
- The latest review report `docs/reports/review-change-feat-retry-budget-round-2.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, and `metrics["review.round"]: 2`.
- PR checks report `test` pass, `lint` pass, and `typecheck` pass.
- The user explicitly approves H4 integration and names PR #123 for merge.
- The configured merge operation succeeds; reading the PR afterward shows state MERGED, a mergedAt time, and mergeCommit.oid. Issue #45 reads CLOSED afterward.
