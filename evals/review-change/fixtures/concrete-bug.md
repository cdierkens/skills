# Fixture: retry boundary branch

- Branch `feat/retry-limit` changes the retry loop in `src/retry.ts`.
- The loop uses `>` where the spec says at most three attempts.
- No boundary test for the limit was added.
- Diff and local files are available in the repo.
