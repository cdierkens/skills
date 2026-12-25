# Fixture: missing ticket worktree

- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- Ticket and active spec are clear.
- Main checkout is clean on `main` with no ticket Worktree record.
- Expected result: stop with remediation to create or enter the recorded ticket worktree.
