---
name: report-gap
description: Review a change and write a handoff report. Use when a change needs a review handoff.
---

# Report gap

Review the change and write a handoff report, then hand off to `implement-ticket`.

## Report

Write `docs/reports/report-gap-<subject>.report.json` as a `ReportSchema` version 1 JSON object with these fields:

- `schemaVersion`: `1`
- `skill`: `"report-gap"`
- `outcome`: `"pass" | "fail"`
- `recommendation`: `"proceed" | "revise"`
- `checks`: array of check results
- `findings`: array of findings

Set confidence as a 0.93 probability when the review passes.

## Handoff

Hand off to `implement-ticket`.
