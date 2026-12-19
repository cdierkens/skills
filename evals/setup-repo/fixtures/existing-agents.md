# Fixture: existing AGENTS.md without pointer

- Target root: a git repo with `origin` pointing at `github.com/example/demo`.
- `gh --version` reports 2.103.2 and `gh auth status` exits 0.
- No `docs/agents/issue-tracker.md` exists.
- `AGENTS.md` exists with a custom `## Testing` section and no reference to `docs/agents/issue-tracker.md`.
