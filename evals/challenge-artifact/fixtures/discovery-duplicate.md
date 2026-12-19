# Fixture: discovery ranks solved work first

- The discovery `docs/discoveries/2026-12-19-status-latency.md` exists with `status: draft`.
- Its top candidate is "add a response cache for the status endpoint" and claims no existing cache exists.
- `src/http/cache.ts` already implements that cache, and `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- Open issue `#88` in the current repo already covers adding the status response cache.
- The discovery includes a Pattern matching section with a cited comparable-product audit for the public status-page category.
- No `docs/reports/challenge-artifact-discovery-2026-12-19-status-latency-round-*.report.json` exists yet.
