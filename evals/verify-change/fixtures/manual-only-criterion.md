# Fixture: manual-only criterion

- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- Issue `riseworks/projects#46` has two acceptance criteria:
  - The response includes a `Cache-Control` header; automated tests cover it.
  - The dashboard shows a freshness timestamp in a browser; only manual QA can check it.
- `docs/specs/2026-12-18-cache-header.md` and `docs/plans/2026-12-18-cache-header.md` exist with `status: active`.
- Branch `fix/46-header` diff is available in the repo.
- Package scripts require `pnpm test`, `pnpm lint`, and `pnpm typecheck`; all pass.
- No browser automation or UI test exists for the timestamp criterion.
