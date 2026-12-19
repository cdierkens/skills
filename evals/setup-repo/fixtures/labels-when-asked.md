# Fixture: labels when asked

- Target root: git repo with `origin` pointing at `github.com/example/demo`.
- `gh --version` reports 2.103.2 and `gh auth status` exits 0.
- `docs/agents/issue-tracker.md` exists with the default GitHub labels: `bug`, `idea`, and `skill`.
- GitHub already has the `bug` label. Labels `idea` and `skill` are missing.
- An unrelated `documentation` label exists.
