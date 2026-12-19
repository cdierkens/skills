# Fixture: no tracker config

- Target repo has `AGENTS.md`, a broken docs link in `README.md`, and a TODO in `src/status.ts`.
- `docs/agents/issue-tracker.md` does not exist.
- `gh` is installed and authenticated, but the skill must not call it without tracker config.
- No existing discovery exists.
