# Fixture: unaccepted evidence gap blocks ticket creation

- Current repo has `docs/audits/2026-12-25-sample-app.md` with `status: draft`, one medium-severity finding `F1`, and ranked improvement candidate `1`.
- `readability.docs` is `not_run` because a required documentation file is missing, and the gap is not recorded under `## Accepted gaps`. No open questions remain.
- A passing challenge report exists with confidence at or above 80 and no missing audits.
- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`, but no ticket must be created while the gap is unaccepted.
- The human says: "Select candidate 1 and create its ticket."
