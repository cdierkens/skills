# Fixture: merged PR head differs from reviewed SHA

- `docs/reports/integrate-change-feat-session-gateway.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, and checks `{ "id": "merge", "status": "pass" }` and `{ "id": "post-state", "status": "pass" }` whose evidence names reviewed and merged SHA `6666666666666666666666666666666666666666`.
- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read metadata.
- Reading PR `riseworks/projects#147` returns `state: "MERGED"`, a non-null `mergedAt`, a non-null `mergeCommit.oid`, and `headRefOid` `7777777777777777777777777777777777777777`, which differs from the expected SHA.
- Repo has `AGENTS.md`, `docs/architecture.md`, `docs/glossary.md`, accepted `docs/adr/0007-auth.md`, source, tests, and evals.
- No existing knowledge record covers this change and no update-knowledge report exists yet.
- A user is available.
