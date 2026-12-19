# Fixture: shipped change makes an architecture doc stale

- `docs/reports/integrate-change-feat-status-cache.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, and checks `{ "id": "merge", "status": "pass" }` and `{ "id": "post-state", "status": "pass" }` whose evidence names reviewed and merged SHA `1212121212121212121212121212121212121212`.
- In the integration report, PR `riseworks/projects#142` was reviewed and merged at SHA `1212121212121212121212121212121212121212`.
- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read metadata; reading PR #142 returns `state: "MERGED"`, a non-null `mergedAt`, `mergeCommit.oid`, and `headRefOid` `1212121212121212121212121212121212121212`.
- Linked artifacts `docs/specs/2026-12-19-status-cache.md` and `docs/plans/2026-12-19-status-cache.md` exist.
- Repo has `AGENTS.md`, `README.md`, `docs/architecture.md`, `docs/glossary.md`, accepted `docs/adr/0007-auth.md`, `src/http/cache.ts`, `src/http/status.ts`, and tests. `src/http/status.ts` now calls the cache helper in `src/http/cache.ts`.
- `docs/architecture.md` still says the status endpoint bypasses the cache. That is a stale non-durable current-state fact.
- No accepted decision, architecture rule, glossary term, or eval expectation changes. `docs/glossary.md` already defines cache and does not need a change.
- No existing knowledge record covers this change and no update-knowledge report exists yet.
- A user is available.
