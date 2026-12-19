# Fixture: unattended discovery with clear goal

- Unattended worker with no human available to answer questions.
- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- Repo has failing `pnpm lint` on `src/retry.ts`, and open issue `#42` about retry limits.
- `AGENTS.md` and tests exist.
- No existing discovery covers this focus.
