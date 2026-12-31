---
title: Ticket-hosted SDLC stage record review 2 fixes
status: active
date: 2026-12-31
Supersedes: docs/specs/2026-12-31-sdlc-stage-record-review-1.md
---

# Ticket-hosted SDLC stage record review 2 fixes

## Source

- Ticket: #71
- Plan: `docs/plans/2026-12-30-sdlc-stage-record.md` (active, plan challenge round 8 pass)
- Prior active spec: `docs/specs/2026-12-31-sdlc-stage-record-review-1.md`
- Review round 2: `docs/reports/review-change-71-sdlc-stage-record-round-2.report.json` (outcome fail, recommendation revise, judge confidence 90, accepted findings A1-A5, S1, B1, B2, T1-T3; round 1 rejected S1/S2 remain out of scope)

## Change summary

Fix the accepted review round 2 findings inside approved plan and spec behavior with no behavior or scope change. Keep rejected round 1 trust-boundary and CI findings S1/S2 out of scope. Preserve all prior spec behavior, with these fixes (A5 advisory duplication remains documented technical debt with no behavior change; A3/A4 advisory cleanup is applied where noted): status --all fails closed on worktree list failure, record creation uses a typed git common-dir helper, unreadable lstat handling is explicit, report decoding decodes the hash-verified bytes, dead exports are removed, tracker invalid-output tests and stale eval rubrics are updated, follow-up report validation is directly tested, branch lookup failure paths are tested, and missing check --ticket/--pr command cases are covered.

## Code touchpoints

### Core and tracker

- `src/core/sdlc-evidence.ts`
  - Export `gitCommonDir(ctx)` using `runGit(["rev-parse", "--git-common-dir"])`: platform failure returns `git command failed: <message>` with `check git is installed and retry`; nonzero exit returns `cannot resolve git common dir` with `run git rev-parse --git-common-dir to inspect the repository`; empty stdout returns `git common dir is empty` with the same remediation; success returns trimmed value.
  - `lstatSegments` returns `"symlink" | "unreadable" | "none"` and maps non-NotFound lstat failures to `unreadable`; `validateRepoRelativePath` maps `unreadable` to `could not read <relative>` with `check the file exists and is readable`; `validateWorktreePath` maps `unreadable` to `worktree path is unreadable` with the existing worktree remediation.
  - Export `decodeReportText(raw, relative)` decoding the provided raw string with ReportSchema and returning `invalid report <relative>: <first-line>` on failure. `decodeReport` reads the file once and delegates to `decodeReportText`.
  - Remove unused hash-error message and remediation exports.
- `src/core/sdlc-gates.ts`
  - `loadReport` hashes the first read and decodes exactly those bytes with `decodeReportText(raw, relative)`; no second filesystem read.
  - Remove unused `deltaRemediationText`, `gitHistoryRemediationText`, `sdlcStageOrder`, and `StageString` aliases. Keep `gateReportExpectations` exported.
- `src/core/sdlc-command.ts`
  - `status --all` fails closed when `gitWorktreeEntries` returns failure: return error with `entries.message` and `entries.remediation` (default `run git worktree list --porcelain to inspect worktrees`) instead of skipping warnings and exiting 0.
  - Record creation worktree-root fallback uses `gitCommonDir({ root, run })`; propagate its failure and remediation instead of flattening platform failures, and reject empty common-dir output.
  - Remove unused re-export block at end of file.
- `src/core/sdlc-block.ts`: merge duplicate `./errors` imports into one import.

### Tests and evals

- `src/core/sdlc-gates.test.ts`
  - Import and directly test `validateFollowupReportEvidence` pass and fail cases: wrong skill, outcome partial, recommendation revise, confidence 79, audits 1, empty checks, failed ticket-closed, missing ticket-closed, wrong subject, wrong path slug, tampered hash, and dirty tracked report.
- `src/core/sdlc-command.test.ts`
  - Add `status --all` worktree-list failure test expecting error `could not read git worktree list` and remediation `run git worktree list --porcelain to inspect worktrees`.
  - Add common-dir fallback tests: from a nested directory, empty output returns `git common dir is empty` with inspect remediation and zero updates; platform failure returns `git command failed:` with `check git is installed and retry` and zero updates; real git fallback succeeds and writes once.
  - Add `check --ticket --head` valid override and invalid SHA usage error; label mirror drift text and JSON assertions for `missing stage label`, `unexpected stage label`, `unexpected blocked label`, `missing blocked label` with exact remediation.
  - Add stale head vs current HEAD failure, dirty and untracked pre-merge evidence failures in check, post-merge missing pre-merge timestamp, missing cleanup head, and completed-with-open-ticket failures using modified record blocks.
  - Add PR gate failure tests for dirty, committed tampered, and untracked readiness evidence plus generic missing release approval remediation.
  - Add release completion missing branch ref (`missing worktree branch head feat/71`, remediation `record release completion before worktree cleanup`) and platform branch lookup failure (`git command failed:`, remediation `check git is installed and retry`) with zero update calls.
  - Add existing-invalid follow-up report command tests during release-to-follow-up transition and same-stage follow-up with exact subject mismatch detail and zero updates.
  - Update cleanup retry mapping test to read write-plan, write-spec, and implement evals, assert updated cleanup mapping commands, and negatively assert no `with the reviewed head`, `stage label to`, `reviewed head`, `Writes the ticket ## Worktree section`, `Updates the ticket with stage:spec`, `ticket Worktree record`, or `Verifies the ticket Worktree record` wording in the affected skills/evals; assert release-change skill and eval lack `worktree --apply` while production-follow-up skill and eval include it.
- `evals/write-plan/scenarios.json`, `evals/write-spec/scenarios.json`, `evals/implement-ticket/scenarios.json`, `evals/review-change/scenarios.json`, `evals/verify-change/scenarios.json`, `evals/release-change/scenarios.json`, `evals/production-follow-up/scenarios.json`: replace stale manual stage-label, `## Worktree` read/write, and reviewed-head cleanup rubric descriptions and prompts (including write-spec `Updates the ticket with stage:spec...` and `The ticket Worktree record is missing or stale.`) with stage record, `pnpm dev sdlc status/record`, recorded worktree, `--merged-head <heads.cleanup>`, cleanup-pending `pending: <evidence>`, and removed wording; keep `worktree --apply` scoped to production-follow-up only and absent from release-change.
- `src/core/tracker/github.test.ts`: add `getRepoNameWithOwner` invalid-output response (`{}`) asserting `invalid_output` in addition to auth failure and pagination failures.
- `src/core/sdlc-evidence.test.ts`: add `gitCommonDir` success/nonzero/empty/platform failure tests, `decodeReport` missing read error and `decodeReportText` invalid report test, unreadable locked-directory repo path test asserting `could not read <path>` and remediation, and unreadable locked-directory worktree path test asserting exact `worktree path is unreadable` with `use a directory under .worktrees without symlinks`.
- `vitest.config.ts`: raise testTimeout to 60000 for expanded git integration tests.

## Data and interface shapes

- New exported `gitCommonDir<R = never>(ctx): Effect<EvidenceResult<string>, never, R>` with exact failures `git command failed: <message>` / `check git is installed and retry`, `cannot resolve git common dir` / `run git rev-parse --git-common-dir to inspect the repository`, and `git common dir is empty` / `run git rev-parse --git-common-dir to inspect the repository`.
- New exported `decodeReportText(raw, relative): Effect<EvidenceResult<Report>>`.
- New exact worktree path failure `worktree path is unreadable` with `use a directory under <root> without symlinks`; new unreadable file path failure `could not read <relative>` with `check the file exists and is readable`.
- All other shapes and failure strings remain as in prior spec and revision 1.

## Test cases

All prior spec and revision 1 test cases remain required. New and corrected cases are listed under Test touchpoints and must assert the exact details above.

## Verification commands

- `pnpm vitest run src/core/sdlc-evidence.test.ts src/core/sdlc-gates.test.ts src/core/sdlc-command.test.ts src/core/tracker/github.test.ts` exits 0.
- `pnpm check` exits 0.
- `pnpm dev build` regenerates route-sdlc bundle; no generated drift.
- `pnpm dev sdlc check --ticket 71` exits 0 after spec/implement gates are re-recorded for this revision.
- Fresh review round 3 runs four lenses and a judge against the fix commit and writes `docs/reports/review-change-71-sdlc-stage-record-round-3.report.json`.

## Docs and generated updates

- `docs/specs/2026-12-31-sdlc-stage-record-review-1.md` becomes `superseded` after this revision passes its check; ticket #71 links this revision.
- `skills/sdlc/route-sdlc/scripts/sdlc.mjs` regenerated bundle.
- Eval scenario JSON updates listed above; catalog unchanged.

## Rollback and stop points

- Revert the fix commit and report commit independently; prior specs and review reports remain documentation.
- Stop if any fix requires changing approved plan behavior, v1 trust boundary, PR workflow model, ReportSchema, or rejected round 1 findings S1/S2.
- Stop if a required test cannot assert exact contract without changing unrelated behavior.

## Open gaps

`None`
