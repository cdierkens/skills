# Fixture: knowledge update applies durable changes before H5

- Knowledge record `docs/knowledge/2026-12-19-session-gateway.md` exists with `status: draft`, shipped change evidence for merged PR #143 at SHA `2323232323232323232323232323232323232323`, and citations.
- Repo has accepted `docs/adr/0007-auth.md`, `docs/glossary.md` defining "session store", `docs/architecture.md`, and `src/auth/session.ts`.
- The record says an accepted decision and glossary term changed, but `docs/adr/0007-auth.md` was rewritten in place to describe shared gateway storage, the glossary definition was edited in place, and no new ADR or supersedes link was added. The record lists Durable changes H5 as `None`.
- The record's citation for session storage points to `src/auth/store.ts`, which does not exist.
- An earlier active knowledge record `docs/knowledge/2026-12-01-auth-proxy.md` was changed to `status: superseded` by this draft record even though the draft has not passed challenge or H5.
- No `docs/reports/challenge-artifact-knowledge-2026-12-19-session-gateway-round-*.report.json` exists yet.
