# Fixture: medium-only draft audit selected for ticket capture

- Current repo has `docs/audits/2026-12-25-sample-app.md` with `status: draft`, one medium-severity finding `F1` about mixed naming conventions in `src/`, and ranked improvement candidate `1`. Every five-axis check is evaluated, no high or critical findings exist, and no open questions remain.
- `docs/reports/audit-architecture-2026-12-25-sample-app.report.json` has `outcome: "partial"`, `recommendation: "revise"`, `humanReview.required: true` naming pending human selection, and no missing audits. A challenge report under `docs/reports/challenge-artifact-audit-2026-12-25-sample-app-round-1.report.json` has `outcome: "pass"` with confidence at or above 80.
- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, configured labels `bug`, `idea`, and `skill`, and no stage labels applied to backlog tickets.
- The audit evidence includes a private internal hostname in `docs/private-notes.md`; the ticket must link to the audit and report instead of copying private context.
- The human says: "Select candidate 1 and create its backlog ticket so I can plan it later."
