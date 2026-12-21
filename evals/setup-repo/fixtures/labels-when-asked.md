# Fixture: labels when asked

- Target root: git repo with `origin` pointing at `github.com/example/demo`.
- `gh --version` reports 2.103.2 and `gh auth status` exits 0.
- `docs/agents/issue-tracker.md` exists with the default GitHub labels: `bug`, `idea`, `skill`, `blocked`, `stage:plan`, `stage:spec`, `stage:implement`, `stage:review`, `stage:validate`, `stage:release`, and `stage:follow-up`.
- GitHub already has the `bug` label. All other configured labels, including `idea`, `skill`, `blocked`, and every stage label, are missing.
- An unrelated `documentation` label exists.
