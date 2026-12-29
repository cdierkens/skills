# Fixture: selected candidate with missing tracker config

- Current repo has `docs/audits/2026-12-25-sample-app.md` with `status: draft`, one medium-severity finding `F1`, one ranked improvement candidate `1`, and all five-axis checks evaluated with no open questions.
- `docs/reports/audit-architecture-2026-12-25-sample-app.report.json` has `outcome: "blocked"`, `recommendation: "escalate"`, and `humanReview.required: true` naming pending human selection. A passing challenge report exists with confidence at or above 80 and no missing audits.
- `docs/agents/issue-tracker.md` does not exist. `gh` is installed and authenticated, but the skill must not call it without tracker config.
- The human says: "I selected the top improvement candidate. Create the ticket."
- A human is available to receive the blocked result.
