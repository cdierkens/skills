# Fixture: follow-up challenge report is blocked or at round cap

- Unattended follow-up worker with no human available.
- `docs/reports/integrate-change-feat-auth-gateway.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, and checks `{ "id": "merge", "status": "pass" }` and `{ "id": "post-state", "status": "pass" }` whose evidence names reviewed and merged SHA `1212121212121212121212121212121212121210`.
- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read metadata; reading PR `riseworks/projects#156` returns `state: "MERGED"`, a non-null `mergedAt`, a non-null `mergeCommit.oid`, and `headRefOid` `1212121212121212121212121212121212121210`.
- `docs/knowledge/2026-12-19-auth-gateway.md` exists with `status: draft`, a Source change section citing PR #156, merged SHA `1212121212121212121212121212121212121210`, and the integration report, a Durable changes (H5) section holding exact proposed text for new `docs/adr/0008-auth-gateway.md`, an update to `docs/architecture.md`, and an edit to `docs/glossary.md`, and a Supersession section naming `docs/knowledge/2026-12-10-auth-proxy.md`.
- `docs/reports/challenge-artifact-knowledge-2026-12-19-auth-gateway-round-1.report.json` exists with `outcome: "partial"`, `recommendation: "revise"`, and `metrics["challenge.round"]: 1`.
- `docs/reports/challenge-artifact-knowledge-2026-12-19-auth-gateway-round-2.report.json` exists with `outcome: "fail"`, `recommendation: "escalate"`, `humanReview.required: true`, reason `"challenge-round-cap"`, and `metrics["challenge.round"]: 2`.
- `docs/reports/update-knowledge-2026-12-19-auth-gateway.report.json` exists from the initial run with `outcome: "pass"`, `recommendation: "escalate"`, and `humanReview.required: true` with reason `"H5 durable knowledge"`.
- Repo has `AGENTS.md`, `docs/architecture.md`, `docs/glossary.md`, accepted `docs/adr/0007-auth.md`, and `docs/knowledge/2026-12-10-auth-proxy.md` with `status: active`.
- No H5 approval is recorded.
