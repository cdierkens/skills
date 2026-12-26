# Fixture: incomplete tracker config blocks audit ticket capture

- Current repo has `docs/audits/2026-12-25-sample-app.md` with `status: draft`, one medium-severity finding `F1`, one ranked candidate `1`, every check evaluated, and no open questions. A passing challenge report records the current audit SHA-256, confidence at or above 80, and no missing audits.
- `docs/agents/issue-tracker.md` exists with valid frontmatter and GitHub provider, but it omits several required stage label keys and has no `## Ticket body` section.
- `gh` is installed and authenticated, but no ticket may be created with an incomplete tracker config.
- The human says: "Select candidate 1 and create its ticket."
