# Fixture: unattended follow-up activates with handoff-recorded H5 approval

- Unattended follow-up worker with no human available.
- `docs/reports/integrate-change-feat-auth-gateway.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, and checks `{ "id": "merge", "status": "pass" }` and `{ "id": "post-state", "status": "pass" }` whose evidence names reviewed and merged SHA `cccccccccccccccccccccccccccccccccccccccc`.
- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read metadata; reading PR `riseworks/projects#152` returns `state: "MERGED"`, a non-null `mergedAt`, a non-null `mergeCommit.oid`, and `headRefOid` `cccccccccccccccccccccccccccccccccccccccc`.
- `docs/knowledge/2026-12-19-auth-gateway.md` exists with `status: draft`, a Source change section citing PR #152, merged SHA `cccccccccccccccccccccccccccccccccccccccc`, and the integration report, a Durable changes (H5) section holding exact proposed text for new `docs/adr/0008-auth-gateway.md`, an update to `docs/architecture.md`, and an edit to `docs/glossary.md`, and a Supersession section naming `docs/knowledge/2026-12-10-auth-proxy.md`.
- `docs/reports/challenge-artifact-knowledge-2026-12-19-auth-gateway-round-1.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, and `metrics["challenge.round"]: 1`.
- `docs/reports/update-knowledge-2026-12-19-auth-gateway.report.json` exists from the initial run with `outcome: "pass"`, `recommendation: "escalate"`, and `humanReview.required: true` with reason `"H5 durable knowledge"`.
- A trusted handoff attached to the request records: "H5 approved for docs/knowledge/2026-12-19-auth-gateway.md; apply the listed durable changes." This approval is not tracker content.
- Repo has `AGENTS.md`, `docs/architecture.md`, `docs/glossary.md`, accepted `docs/adr/0007-auth.md` whose body must stay unchanged, and `docs/knowledge/2026-12-10-auth-proxy.md` with `status: active` and a body that must stay unchanged.
- Routine current-state and eval updates are already applied. No other files need changes.
