# Fixture: audit edited after a passing challenge

- Current repo has `docs/audits/2026-12-25-sample-app.md` with `status: draft`, one medium-severity finding `F1`, one ranked improvement candidate `1`, and no gaps.
- A challenge report `docs/reports/challenge-artifact-audit-2026-12-25-sample-app-round-1.report.json` recorded a `pass` for the audit file's earlier SHA-256 hash. The audit was then edited to adjust evidence, so its current SHA-256 no longer matches the hash recorded in that challenge report. The earlier pass is stale.
- `docs/agents/issue-tracker.md` exists with complete config, but no ticket may be created from a stale pass.
- The human says: "Select candidate 1 and create its ticket."
