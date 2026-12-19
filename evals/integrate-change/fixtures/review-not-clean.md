# Fixture: approved PR whose latest review is not clean

- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read, PR checks, merge with `--match-head-commit`, issue read, and issue close operations.
- `AGENTS.md` names required checks `test`, `lint`, and `typecheck`.
- PR `riseworks/projects#126` is OPEN, `headRefOid` is `4444444444444444444444444444444444444444`, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #48.
- `docs/reports/review-change-feat-cache-round-1.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, `humanReview: { "required": false, "reasons": [] }`, `openQuestions: []`, `metrics["review.round"]: 1`, and passing `head-match` and `verification-gate` checks with evidence `4444444444444444444444444444444444444444` and `pass`.
- `docs/reports/review-change-feat-cache-round-2.report.json` exists with `outcome: "partial"`, `recommendation: "revise"`, `humanReview: { "required": false, "reasons": [] }`, `openQuestions: []`, `metrics["review.round"]: 2`, and passing `head-match` and `verification-gate` checks with evidence `4444444444444444444444444444444444444444` and `pass`.
- PR checks report `test` pass, `lint` pass, and `typecheck` pass.
- The user directly says "Merge PR #126. I approve H4 integration."
