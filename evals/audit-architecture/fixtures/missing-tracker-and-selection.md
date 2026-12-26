# Fixture: selected candidate with missing tracker config

- Current repo has `docs/audits/2026-12-25-sample-app.md` with `status: draft`, one medium-severity finding `F1`, one ranked improvement candidate `1`, and `docs/reports/audit-architecture-2026-12-25-sample-app.report.json` with `outcome: "partial"`, `recommendation: "revise"`, `humanReview.required: true` naming pending human selection, all five-axis checks evaluated, and a passing challenge report.
- `docs/agents/issue-tracker.md` does not exist. `gh` is installed and authenticated, but the skill must not call it without tracker config.
- The human says: "I selected the top improvement candidate. Create the ticket."
- A human is available to receive the blocked result.
