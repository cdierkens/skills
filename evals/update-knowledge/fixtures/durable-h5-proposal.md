# Fixture: shipped change changes an accepted decision and glossary term

- `docs/reports/integrate-change-feat-session-gateway.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, and checks `{ "id": "merge", "status": "pass" }` and `{ "id": "post-state", "status": "pass" }` whose evidence names reviewed and merged SHA `2323232323232323232323232323232323232323`.
- In the integration report, PR `riseworks/projects#143` was reviewed and merged at SHA `2323232323232323232323232323232323232323`.
- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read metadata; reading PR #143 returns `state: "MERGED"`, a non-null `mergedAt`, `mergeCommit.oid`, and `headRefOid` `2323232323232323232323232323232323232323`.
- Repo has `AGENTS.md`, `README.md`, `docs/architecture.md`, `docs/glossary.md`, accepted `docs/adr/0007-auth.md`, `src/auth/session.ts`, tests, and `evals/discover/scenarios.json` with valid scenarios. Existing ADR files run through 0007.
- `src/auth/session.ts` now writes sessions to a shared gateway. The accepted decision in `docs/adr/0007-auth.md`, the architecture rule in `docs/architecture.md`, and the glossary definition of "session store" in `docs/glossary.md` are now obsolete. The next ADR number is 0008, targeting `docs/adr/0008-session-gateway.md`.
- The change does not alter any promoted skill behavior or eval expectation.
- No existing knowledge record covers this change and no update-knowledge report exists yet.
- A user is available to approve or reject H5.
