# Fixture: existing tracker config

- Target root: a GitHub repo.
- `gh --version` reports 2.103.2 and `gh auth status` exits 0.
- `docs/agents/issue-tracker.md` exists with only labels `bug: defect`, `idea: enhancement`, and `skill: skill`.
- The required `blocked` key and all seven `stage-*` label keys are missing from the existing config.
