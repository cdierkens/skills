# Fixture: medium-only draft audit selected for ticket capture

- Current repo has `docs/audits/2026-12-25-sample-app.md` with `status: draft`, one medium-severity finding `F1` about mixed naming conventions in `src/`, and ranked improvement candidate `1`. Every five-axis check is evaluated, committed `dist/main.js` exists, no high or critical findings exist, and no open questions remain.
- `docs/reports/audit-architecture-2026-12-25-sample-app.report.json` has `outcome: "blocked"`, `recommendation: "escalate"`, `humanReview.required: true` naming pending human selection, and no missing audits. A challenge report under `docs/reports/challenge-artifact-audit-2026-12-25-sample-app-round-1.report.json` has `outcome: "pass"` with confidence at or above 80.
- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, configured labels `bug`, `idea`, and `skill`, and no stage labels applied to backlog tickets.
- The audit found a private internal hostname in `docs/private-notes.md`; the audit and report record only a redacted path and type, never the hostname. No private context is copied into the audit, report, or ticket; the ticket links to the redacted audit and report.
- The human says: "Select candidate 1 and create its backlog ticket so I can plan it later."
