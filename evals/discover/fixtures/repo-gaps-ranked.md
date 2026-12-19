# Fixture: repo evidence with several gaps

- Target repo has `AGENTS.md`, `docs/onboarding.md`, source code, tests, and recent commits.
- `docs/agents/issue-tracker.md` exists with GitHub provider and `gh` is authenticated.
- Open issue `#88` asks for a status endpoint response cache and `#91` reports an outdated onboarding command.
- `docs/onboarding.md` still documents removed command `pnpm old-script`, and `src/http/cache.ts` has no status endpoint cache.
- `pnpm test` passes; no repo metrics or logs are available.
- No existing discovery covers this focus.
- A user is available to choose after the discovery.
