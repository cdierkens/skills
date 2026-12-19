# Fixture: second challenge round with a remaining contradiction

- The brief `docs/briefs/2026-12-19-cache-ttl.md` exists with `status: draft`.
- `src/http/cache.ts` sets a five-minute TTL on cache entries.
- The brief still claims cache entries never expire, so one material contradiction remains.
- `docs/reports/challenge-artifact-brief-cache-ttl-round-1.report.json` exists with `metrics["challenge.round"]: 1`, `outcome: "partial"`, `recommendation: "revise"`, and a finding about the same TTL contradiction.
- No round 2 report exists.
