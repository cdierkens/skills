# Fixture: material edit after a passing round

- The brief `docs/briefs/2026-12-19-post-pass-edit.md` exists with `status: draft`.
- `docs/reports/challenge-artifact-brief-2026-12-19-post-pass-edit-round-1.report.json` exists with `metrics["challenge.round"]: 1`, `outcome: "pass"`, and `recommendation: "proceed"`.
- The producer then edited the brief and changed its timeout claim to 30 seconds.
- `src/config.ts` sets the default timeout to 10 seconds, so the new claim contradicts current code.
- All other brief claims still match their cited sources.
- No round 2 report exists.
