# Fixture: parked selection after passing challenge

- Scope defaults to the current repo.
- Static inspection finds one medium-severity duplication finding and one ranked improvement candidate. Every other five-axis check passes, and no source is missing.
- A fresh `challenge-artifact` audit check passes at confidence at or above 80 with no missing audits, recording `audit/challenge` as `pass`.
- The audit exists as `docs/audits/2026-12-25-sample-app.md` with `status: draft`; its report has `outcome: "blocked"`, `recommendation: "escalate"`, and `humanReview.required: true` naming pending human selection.
- After the selection decision overview, the human says: "Park this audit for now. Do not create any tickets."
