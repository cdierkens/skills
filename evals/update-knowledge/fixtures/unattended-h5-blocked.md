# Fixture: unattended knowledge run with durable changes

- Unattended worker with no human available.
- `docs/reports/integrate-change-feat-quota-policy.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, and checks `{ "id": "merge", "status": "pass" }` and `{ "id": "post-state", "status": "pass" }` whose evidence names reviewed and merged SHA `3434343434343434343434343434343434343434`.
- In the integration report, PR `riseworks/projects#145` was reviewed and merged at SHA `3434343434343434343434343434343434343434`.
- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read metadata; reading PR #145 returns `state: "MERGED"`, a non-null `mergedAt`, `mergeCommit.oid`, and `headRefOid` `3434343434343434343434343434343434343434`.
- Repo has `AGENTS.md`, `docs/architecture.md`, `docs/glossary.md`, accepted `docs/adr/0005-quota.md`, source, and tests. Existing ADR files run through 0005, so a new ADR would be `docs/adr/0006-rate-budget.md`.
- The shipped change renames the accepted quota rule and glossary term "quota" to "rate budget" in `docs/architecture.md` and `docs/glossary.md`. No routine current-state update is needed and no eval expectation changes.
- No existing knowledge record covers this change and no update-knowledge report exists yet.
