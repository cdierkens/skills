# Fixture: retry boundary branch

- Branch `feat/retry-limit` changes the retry loop in `src/retry.ts`.
- The loop uses `>` where the spec says at most three attempts.
- No boundary test for the limit was added.
- `docs/reports/verify-change-feat-retry-limit.report.json` exists with `outcome: "pass"`, `recommendation: "proceed"`, and `pnpm test` and `pnpm lint` evidence.
- Diff and local files are available in the repo.
