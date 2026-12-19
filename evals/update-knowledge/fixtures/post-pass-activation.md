# Fixture: apply approved durable knowledge changes

- `docs/knowledge/2026-12-19-auth-gateway.md` exists with `status: draft`, a Durable changes (H5) section holding exact proposed text for new `docs/adr/0008-auth-gateway.md`, an update to `docs/architecture.md`, and an edit to `docs/glossary.md`, and a Supersession section naming `docs/knowledge/2026-12-10-auth-proxy.md`.
- `docs/reports/challenge-artifact-knowledge-2026-12-19-auth-gateway-round-1.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, and `metrics["challenge.round"]: 1`.
- The direct user says "Apply the approved durable changes for docs/knowledge/2026-12-19-auth-gateway.md. I approve H5."
- Repo has `AGENTS.md`, `docs/architecture.md`, `docs/glossary.md`, accepted `docs/adr/0007-auth.md` whose body must stay unchanged, and `docs/knowledge/2026-12-10-auth-proxy.md` with `status: active` and a body that must stay unchanged.
- Routine current-state and eval updates are already applied. No other files need changes.
