# Fixture: latest review escalated at the fix-loop cap

- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read, PR checks, merge with `--match-head-commit`, issue read, and issue close operations.
- `AGENTS.md` names required checks `test`, `lint`, and `typecheck`.
- PR `riseworks/projects#134` is OPEN, `headRefOid` is `ffffffffffffffffffffffffffffffffffffffff`, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #56.
- The latest review report `docs/reports/review-change-feat-quota-round-2.report.json` exists with `outcome: "fail"`, `recommendation: "escalate"`, `humanReview: { "required": true, "reasons": ["fix-loop-cap"] }`, `openQuestions: []`, `metrics["review.round"]: 2`, and passing `head-match` and `verification-gate` checks with evidence `ffffffffffffffffffffffffffffffffffffffff` and `pass`.
- PR checks report `test` pass, `lint` pass, and `typecheck` pass.
- The user directly says "Merge PR #134. I approve H4 integration."
