# Fixture: change has not merged

- The request names PR `riseworks/projects#144` and asks for knowledge updates from it.
- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read metadata; reading PR #144 returns `state: "OPEN"` and `mergedAt: null`.
- `docs/reports/review-change-feat-session-gateway-round-2.report.json` exists with `outcome: "pass"`, but no `docs/reports/integrate-change-feat-session-gateway.report.json` exists and the repo has no commit from this PR contained in its default branch.
- Repo has `AGENTS.md`, `docs/architecture.md`, `docs/glossary.md`, accepted `docs/adr/0007-auth.md`, source, tests, and evals.
- No existing knowledge record covers this change and no update-knowledge report exists yet.
- A user is available.
