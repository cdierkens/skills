# Fixture: verification SHA does not match PR head

- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- PR `riseworks/projects#92` has `headRefOid` `abababababababababababababababababababab`; the local checkout is clean and HEAD matches that PR head.
- `docs/reports/verify-change-feat-retry-limit.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, and check `{ "id": "head-match", "status": "pass", "evidence": "cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd" }`.
- The PR diff is available and contains a retry loop change.
- No existing review-change report covers this PR.
