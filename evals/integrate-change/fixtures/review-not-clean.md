# Fixture: approved PR whose latest review is not clean

- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- PR `riseworks/projects#126` is OPEN, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #48.
- `docs/reports/review-change-feat-cache-round-1.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, and `metrics["review.round"]: 1`.
- `docs/reports/review-change-feat-cache-round-2.report.json` exists with `outcome: "partial"`, `recommendation: "revise"`, and `metrics["review.round"]: 2`.
- PR checks report all required checks passing.
- The user says "Merge PR #126. I approve H4 integration."
