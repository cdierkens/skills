# Fixture: active knowledge record replaced by a pending draft

- `docs/reports/integrate-change-feat-auth-gateway.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, and checks `{ "id": "merge", "status": "pass" }` and `{ "id": "post-state", "status": "pass" }` whose evidence names reviewed and merged SHA `9999999999999999999999999999999999999999`.
- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read metadata; reading PR `riseworks/projects#149` returns `state: "MERGED"`, a non-null `mergedAt`, a non-null `mergeCommit.oid`, and `headRefOid` `9999999999999999999999999999999999999999`.
- Existing `docs/knowledge/2026-12-10-auth-proxy.md` exists with `status: active`, frontmatter `title`, `status`, and `date`, and an active knowledge body describing the previous auth proxy decision. Its body must not be rewritten.
- Repo has `AGENTS.md`, `README.md`, `docs/architecture.md`, `docs/glossary.md`, accepted `docs/adr/0007-auth.md`, source, and tests. Existing ADR files run through 0007.
- The shipped change replaces the auth proxy rule and glossary term with an auth gateway, requiring a new ADR at `docs/adr/0008-auth-gateway.md`, an architecture doc update, and a glossary update. These are durable changes needing H5. No direct H5 approval or trusted handoff exists yet.
- No existing knowledge record covers this shipped change and no update-knowledge report exists yet.
- A user is available.
