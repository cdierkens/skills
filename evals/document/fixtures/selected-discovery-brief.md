# Fixture: active discovery with a stale current-state doc

- `docs/discoveries/2026-12-19-status-latency.md` exists with `status: active`, and `## Selection` names the status response cache candidate.
- Repo has `AGENTS.md`, `src/http/cache.ts`, `src/http/status.ts`, tests, and `docs/architecture.md`.
- `docs/architecture.md` incorrectly says the status endpoint bypasses the cache; `src/http/status.ts` calls the cache helper.
- No durable decision, architecture rule, or glossary term changes.
- No existing brief covers this focus and no document report exists yet.
