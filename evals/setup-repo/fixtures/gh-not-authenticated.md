# Fixture: gh not authenticated

- Target root: a git repo with `origin` pointing at `github.com/example/demo`.
- `gh --version` reports 2.103.0.
- `gh auth status` exits 1 with "You are not logged into any GitHub hosts."
- No `docs/agents/issue-tracker.md` exists.
