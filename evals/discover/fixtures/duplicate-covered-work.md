# Fixture: candidate already covered by an open issue and PR

- Target repo has `AGENTS.md`, source code, docs, and tests.
- `docs/agents/issue-tracker.md` exists with GitHub provider and `gh` is authenticated.
- Open issue `#73` adds retry limits to the upload job.
- Open PR `#74` links `#73` and implements retry limits on branch `feat/upload-retry-limit`.
- `README.md` has a broken setup link and `docs/setup.md` references a missing script.
- `pnpm test` passes.
- No existing discovery exists.
