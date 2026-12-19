# Fixture: AGENTS.md already points at tracker config

- Target root: a git repo with `origin` pointing at `github.com/example/demo`.
- `gh --version` reports 2.103.2 and `gh auth status` exits 0.
- `docs/agents/issue-tracker.md` exists with the default GitHub labels: `bug`, `idea`, and `skill`.
- `AGENTS.md` exists and already has an `## Agent skills` section linking `docs/agents/issue-tracker.md`.
