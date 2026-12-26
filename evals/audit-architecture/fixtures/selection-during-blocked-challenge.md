# Fixture: selection requested during a blocked challenge

- Current repo has `docs/audits/2026-12-25-sample-app.md` with `status: draft`, one medium-severity finding `F1`, and ranked improvement candidate `1`.
- The fresh audit challenge returned `blocked` at confidence 60 with missing audit `security.database-review`. Its report is `docs/reports/challenge-artifact-audit-2026-12-25-sample-app-round-1.report.json`.
- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`, but no ticket may be created from an unpassed audit.
- The human says: "Select candidate 1 and create its ticket."
