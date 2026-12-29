# Fixture: selection requested during a round-capped audit

- Current repo has `docs/audits/2026-12-25-sample-app.md` with `status: draft`, one medium-severity finding `F1`, and ranked improvement candidate `1`.
- Two prior audit challenge reports have `outcome: "partial"` and `recommendation: "revise"`. The fresh check returned `revise` for round 3, reaching the third consecutive `revise` cap.
- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`, but no ticket may be created from a round-capped audit.
- The human says: "Select candidate 1 and create its ticket."
