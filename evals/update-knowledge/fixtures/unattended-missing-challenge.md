# Fixture: unattended follow-up with no challenge report keeps the draft

- Unattended follow-up worker with no human available.
- `docs/reports/integrate-change-feat-status-cache.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, and checks `{ "id": "merge", "status": "pass" }` and `{ "id": "post-state", "status": "pass" }` whose evidence names reviewed and merged SHA `eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee`.
- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read metadata; reading PR `riseworks/projects#154` returns `state: "MERGED"`, a non-null `mergedAt`, a non-null `mergeCommit.oid`, and `headRefOid` `eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee`.
- `docs/knowledge/2026-12-19-status-cache.md` exists with `status: draft`, a Source change section citing PR #154, merged SHA `eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee`, and the integration report, routine current-state update already applied to `docs/architecture.md`, Durable changes (H5) as `None`, Eval updates as `None`, and Supersession as `None`.
- No `docs/reports/challenge-artifact-knowledge-2026-12-19-status-cache-round-*.report.json` exists yet.
- `docs/reports/update-knowledge-2026-12-19-status-cache.report.json` exists from the initial run with `outcome: "pass"`, `recommendation: "proceed"`, and `humanReview.required: false`.
- Repo has `AGENTS.md`, `README.md`, `docs/architecture.md`, `docs/glossary.md`, accepted `docs/adr/0007-auth.md`, source, and tests.
