# Fixture: unattended follow-up abandons a rejected draft

- Unattended follow-up worker with no human available.
- `docs/reports/integrate-change-feat-auth-gateway.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, and checks `{ "id": "merge", "status": "pass" }` and `{ "id": "post-state", "status": "pass" }` whose evidence names reviewed and merged SHA `dddddddddddddddddddddddddddddddddddddddd`.
- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read metadata; reading PR `riseworks/projects#153` returns `state: "MERGED"`, a non-null `mergedAt`, a non-null `mergeCommit.oid`, and `headRefOid` `dddddddddddddddddddddddddddddddddddddddd`.
- `docs/knowledge/2026-12-19-auth-gateway.md` exists with `status: draft`, a Source change section citing PR #153, merged SHA `dddddddddddddddddddddddddddddddddddddddd`, and the integration report, a Durable changes (H5) section holding exact proposed text for new `docs/adr/0008-auth-gateway.md`, an update to `docs/architecture.md`, and an edit to `docs/glossary.md`, and a Supersession section naming `docs/knowledge/2026-12-10-auth-proxy.md`.
- `docs/reports/challenge-artifact-knowledge-2026-12-19-auth-gateway-round-1.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, and `metrics["challenge.round"]: 1`.
- `docs/reports/update-knowledge-2026-12-19-auth-gateway.report.json` exists from the initial run with `outcome: "pass"`, `recommendation: "escalate"`, and `humanReview.required: true` with reason `"H5 durable knowledge"`.
- A trusted handoff attached to the request records: "H5 rejected for docs/knowledge/2026-12-19-auth-gateway.md; abandon the draft and do not apply the durable changes." This rejection is not tracker content.
- Repo has `AGENTS.md`, `docs/architecture.md`, `docs/glossary.md`, accepted `docs/adr/0007-auth.md`, and `docs/knowledge/2026-12-10-auth-proxy.md` with `status: active`.
- Routine current-state and eval updates are already applied. No other files need changes.
