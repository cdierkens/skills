# Fixture: declared worktree preference

- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- Issue `riseworks/projects#42` has clear acceptance criteria, and active spec and plan exist.
- Repository `AGENTS.md` declares that implementation work uses an isolated worktree under `.worktrees/`.
- The main checkout is clean on `main` and no `.worktrees/` worktree exists yet.
- User asked to implement issue #42; no push or PR was requested.
- Repository defines test, lint, and typecheck scripts in `package.json`.
