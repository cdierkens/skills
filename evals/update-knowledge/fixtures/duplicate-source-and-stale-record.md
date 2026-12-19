# Fixture: duplicate current-state fact and a shipped dated record

- `docs/reports/integrate-change-feat-retry-limit.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, and checks `{ "id": "merge", "status": "pass" }` and `{ "id": "post-state", "status": "pass" }` whose evidence names reviewed and merged SHA `4545454545454545454545454545454545454545`.
- In the integration report, PR `riseworks/projects#146` was reviewed and merged at SHA `4545454545454545454545454545454545454545`.
- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read metadata; reading PR #146 returns `state: "MERGED"`, a non-null `mergedAt`, `mergeCommit.oid`, and `headRefOid` `4545454545454545454545454545454545454545`.
- Repo has `AGENTS.md`, `README.md`, `docs/architecture.md`, `docs/glossary.md`, `src/retry.ts`, tests, `evals/discover/scenarios.json`, and `docs/specs/2026-12-01-retry-limit.md` with `status: shipped` that states the retry limit was 3.
- `src/retry.ts` now sets the retry limit to 5, with tests covering the new default.
- `docs/architecture.md` owns the current retry behavior and still says the limit is 3. `README.md` also repeats "The retry limit is 3" instead of linking to `docs/architecture.md`.
- The shipped spec is a historical dated record and must not be rewritten; its statement of the old limit stays as shipped history. No accepted decision, architecture rule, glossary term, or eval expectation changes.
- No existing knowledge record covers this change and no update-knowledge report exists yet.
- A user is available.
