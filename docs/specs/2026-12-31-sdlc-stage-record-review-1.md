---
title: Ticket-hosted SDLC stage record review 1 fixes
status: superseded
date: 2026-12-31
Supersedes: docs/specs/2026-12-30-sdlc-stage-record.md
---

# Ticket-hosted SDLC stage record review 1 fixes

## Source

- Ticket: #71
- Plan: `docs/plans/2026-12-30-sdlc-stage-record.md` (active, plan challenge round 8 pass)
- Prior active spec: `docs/specs/2026-12-30-sdlc-stage-record.md`
- Review round 1: `docs/reports/review-change-71-sdlc-stage-record-round-1.report.json` (outcome fail, recommendation revise, judge confidence 93, accepted findings B1-B6, A1-A4, A7-A9, T4-T13, S3; rejected S1/S2 as approved plan/ADR risks)

## Change summary

Fix the accepted review findings inside approved plan and spec behavior with no behavior or scope change. Keep the v1 trust boundary, CI model, and rejected findings S1/S2 unchanged. Preserve the five core modules, CLI, route skill, tracker reads, stage skills, docs, workflow, and report contract. Apply the fixes below and rerun `pnpm check`, `pnpm dev sdlc check --ticket 71`, and a fresh review round 2.

## Code touchpoints

### Core gates and state

- `src/core/sdlc-gates.ts`
  - Review gate: require `heads.reviewed` and `heads.implemented` present and, unless the post-merge pre-merge head skip applies, require `evaluateHeadRelation("reviewed", implemented, reviewed)` to pass before waiver evaluation. Keep only report criteria waived.
  - Validate gate: require `heads.validated` and `heads.reviewed` present and, unless the post-merge head skip applies, require `evaluateHeadRelation("validated", reviewed, validated)` to pass before waiver evaluation.
  - Spec waiver: require `gates.spec` with non-empty `artifactPath` and `artifactSha256`; fail `missing spec artifact` before returning waived when absent.
  - Implement gate: after waiver handling, require `gates.spec` with non-empty artifact path and hash or fail `missing spec artifact`; `spec-prerequisites` evidence checks use those non-empty values.
  - Add exported `validateFollowupReportEvidence({ record, root, run })` that validates only the recorded follow-up report path, post-merge tracked/clean state, hash, ReportSchema, skill `production-follow-up`, metrics `followup.confidence` and `followup.audits_missing`, exact subject `ticket #<n>`, path pattern `docs/reports/production-follow-up-<slug>.report.json`, and `ticket-closed` check pass. It does not require completion, closure, pre-merge timestamp, cleanup head, or release ancestry.
  - `legacyWarning` matches configured stage labels case-insensitively so mixed-case labels warn whenever `deriveNextSkill` returns `legacy-missing-record`.
  - Remove duplicate frontmatter status helper and `stripStatusLine` alias; reuse `decodeReport` and `artifactSha256` from `sdlc-evidence.ts` for report decoding and artifact hashing.
- `src/core/sdlc-block.ts`
  - `locateMarkers` returns `expected exactly one sdlc state block` only when marker counts are equal and at least two complete marker pairs exist. Unmatched or extra markers such as two starts with no end return `sdlc state block markers are incomplete or out of order`.
- `src/core/sdlc-evidence.ts`
  - `validateRepoRelativePath` requires a regular file at the resolved path; directories and non-files return `path is missing` with `create or restore <path>`.
  - `validateWorktreePath` returns failure with remediation `set one 'Worktree root: <repo-relative-path>' line in AGENTS.md` for invalid `AGENTS.md` worktree config: parser failure returns `invalid worktree root config: <reason>` where the reason is exactly `duplicate Worktree root line` or `empty Worktree root value`; an absolute path returns `invalid worktree root config: absolute path`; and an unreadable `AGENTS.md` (not NotFound) returns `worktree root config is unreadable`.
  - `runGit` returns `GitRunResult`: success with exit code or `{ ok: false, message }` for `CommandRunner` platform failures. Every git helper returns failure `git command failed: <message>` with remediation `check git is installed and retry` on platform failure; it never maps spawn failure to exit code 1 or `ancestor: false`.
  - `gitChangedPaths` runs `git diff --name-only -z --no-renames <earlier> <later>` and splits on NUL without trimming paths, so paths with leading or trailing whitespace keep their exact bytes for `docs/reports/` matching.
  - `parseTicketReferenceText` strips inline code spans with matching backtick runs and requires a non-token boundary after issue URL numbers, so double-backtick code and `/issues/71abc` do not resolve tickets.
- `src/core/sdlc-command.ts`
  - `status --all` fails closed on any `parseSdlcBlock` error with the block message and remediation instead of treating malformed, duplicate, partial, or mismatched blocks as absent records.
  - Replace `readIfReadable` zero-hash fallback with `requireEvidenceHash(root, run, relative, kind, hash, requireTracked)`: validate repo-relative path, require tracked/clean pre-merge evidence or post-merge tracked-clean/untracked state, read the file, and fail with the pinned path, evidence-state, or `could not read <path>` error. Use it for every supplied plan/spec/implement/review/validate/readiness/release/followup artifact and report hash. No fabricated zero hash is stored.
  - Evidence owner checks allow `--spec <path>` with `--waive spec` when `--spec-report` and `--spec-check` are absent so a partial spec artifact can be recorded on forward, same-stage (including plan), or backward-to-spec transitions. Determine partial waiver application from post-transition `draft.gates.spec` and skip the full spec evidence requirement only when the partial artifact was applied. Full spec evidence still requires `--spec`, `--spec-report`, and `--spec-check`.
  - Validate `--spec` partial waiver artifact with `requireEvidenceHash` as tracked pre-merge spec path, any frontmatter status allowed.
  - `--followup-report` is validated on every supplied use, including during release-to-follow-up transition, through `validateFollowupReportEvidence`; invalid or missing reports fail before write. Remove the prior `completing: true` probe and synthetic closed issue outside `--complete`.
  - Release completion branch ref lookup uses `Effect.result`; platform failure returns `git command failed: <message>` remediation `check git is installed and retry`, while nonzero exit or non-40-hex output returns `missing worktree branch head <branch>` remediation `record release completion before worktree cleanup`.
  - PR check explicitly checks `implemented -> reviewed` and `reviewed -> validated` evidence-only deltas independent of gate waivers and adds head failures with `head mismatch: <later> expected <earlier> got <later>` or the evidence delta error before checking reviewed/validated against the PR head.
  - Remove duplicate issue lookup helper; use one `getIssueOrFail`.
- `src/skill-scripts/sdlc/route-sdlc/sdlc.ts`
  - Treat a missing value or a next token starting with `--` as missing `--root` value and return `error: --root requires a path` with script remediation.
  - Export `entrypointMatches(entry, selfUrl)` using `fs.realPath` on both `process.argv[1]` and `fileURLToPath(import.meta.url)`; use top-level await with `NodeServices.layer` to decide whether to call `runCli`, matching existing skill script entrypoints. Rebuild `skills/sdlc/route-sdlc/scripts/sdlc.mjs`.
- `skills/sdlc/release-change/SKILL.md`
  - Replace manual `stage:follow-up` label instruction in Perform the release step 4 with the `pnpm dev sdlc record --ticket <n> --stage follow-up --release-report ... --release-commit ...` command and say not to edit the stage label by hand.

### Test touchpoints

- `src/core/sdlc-gates.test.ts`
  - Fix tests that previously passed for the wrong reason: write altered report bytes to tracked report paths and record their actual hashes; assert exact `subject mismatch`, `report check failed: manual-qa`, and `release commit not ancestor of <expectedHead>` details using a recorded release commit later than expected head.
  - Add table-driven common report failures for wrong skill, outcome, recommendation, confidence 79, audits 1, empty checks, failed and not_run checks, wrong report path; tampered challenge hash, artifact hash mismatch with remediation, read error `could not read <path>` with remediation `check the file exists and is readable` using a clean fake git runner and unreadable file, all six waivers with exact detail, spec waiver/implement missing spec artifact, mixed-case legacy warning, and review/validate waiver head presence/relation failures B1.
- `src/core/sdlc-command.test.ts`
  - Add status --all malformed-block fail-closed and pagination/warning test with 32 issues, active record worktree excluded, completed record, closed-issue record, and stale worktree warned; assert legacy warnings only (`ticket-closed` remains a follow-up report check tested through record/follow-up validation).
  - Add invalid waived evidence path rejection (absolute, untracked report, directory path, and unreadable tracked report via a clean fake git runner) with `could not read <path>` plus `check the file exists and is readable` for unreadable and zero update calls for all cases; plan-stage and backward-to-spec partial spec waiver; cleanup mapping assertions for `cleanup-pending` with `pending: worktree busy`, updated pending evidence, and `removed` with `removed`; a production-follow-up cleanup retry mapping fixture asserting `pnpm dev worktree --remove <branch> --merged-head <heads.cleanup>`, success and failure record updates with `--worktree-status removed --cleanup removed` and `--worktree-status cleanup-pending --cleanup "pending: <one-line evidence>"`, and fallback `pnpm dev worktree --apply` when `heads.cleanup` is not a full 40-hex SHA scoped only to production-follow-up and its eval rubric description (remove-command and cleanup-pending/removed assertions apply to both release-change and production-follow-up skills and their eval rubrics); invalid followup report during release transition and same-stage with no update; PR head-delta pass with report-only head and fail with code change; fresh-clone check with fake git runner asserting no `cat-file` and single follow-up `merge-base` call; concurrent issue change abort; readback mismatch; full CLI failure mapping for all six tracker error codes, missing label keys, missing ticket body sections, and shallow git history surfacing `fail head: missing git history for HEAD` with fetch-history remediation; and CLI smoke spawn.
- `src/core/sdlc-evidence.test.ts`
  - Update exact `git diff --name-only -z --no-renames` command and NUL output; add directory-not-file path failure, worktree root config failure cases with exact messages for duplicate (`invalid worktree root config: duplicate Worktree root line`), empty (`invalid worktree root config: empty Worktree root value`), absolute (`invalid worktree root config: absolute path`), and unreadable `AGENTS.md` (`worktree root config is unreadable`) with the exact remediation, post-merge tracked dirty failure, git helper failure cases (invalid HEAD length, cat-file success, ancestor exit 1 and nonzero, worktree/changed-path failure, platform spawn failure `git command failed:`), single-file delta rejections for `src/a.ts`, `docs/plans/a.md`, and ` docs/reports/evil.ts`, and parser double-backtick/malformed URL exactness.
- `src/core/sdlc-state.test.ts`: seed `lastTransitionReason` before forward transition and assert clearing; assert validate-to-implement clears `releaseReadiness` and `followUpDueAt`; add positive custom stage label legacy match; reject empty waiver `approvedBy`.
- `src/core/sdlc-block.test.ts`: add duplicate start-only and end-only marker cases expecting incomplete or out-of-order error.
- `src/skill-scripts/sdlc/route-sdlc/sdlc.test.ts`: add `--root --json` option-as-value rejection and symlinked entrypoint realpath plus linked bundle `--help` spawn test.
- `src/core/right-size.test.ts`: replace placeholder `legacy probe` skip with real `Legacy and worktree warnings:` and `legacy-missing-record` assertions.
- `src/core/tracker/github.test.ts`: add failure and invalid-output assertions for `getRepoNameWithOwner` and `listOpenIssuesAll` pagination.

## Data and interface shapes

- New exported function `validateFollowupReportEvidence<R = never>({ record, root, run }): Effect<EvaluatedGate, never, FileSystem | Path | R>`.
- New exact failure detail `missing spec artifact` for spec waiver without recorded spec artifact and implement gate without recorded spec artifact; implement `spec-prerequisites` evidence mismatch keeps `spec-prerequisites evidence does not contain <spec-path> <spec-sha256>` using non-empty values.
- Platform git failures use `git command failed: <message>` with remediation `check git is installed and retry`.
- `gitChangedPaths` command args become `["diff", "--name-only", "-z", "--no-renames", earlier, later]` and paths split on NUL.
- Worktree root config failure messages are `invalid worktree root config: <reason>` where the parser reasons are `duplicate Worktree root line` and `empty Worktree root value`, `invalid worktree root config: absolute path`, and `worktree root config is unreadable`; remediation is `set one 'Worktree root: <repo-relative-path>' line in AGENTS.md`.
- All other record, status, check, PR gate, and report shapes remain unchanged from the prior spec.

## Test cases

All prior spec test cases remain required. The new and corrected cases are listed under Test touchpoints and must assert the exact details above.

## Verification commands

- `pnpm check` exits 0.
- `pnpm vitest run src/core/sdlc-state.test.ts src/core/sdlc-block.test.ts src/core/sdlc-evidence.test.ts src/core/sdlc-gates.test.ts src/core/sdlc-command.test.ts src/skill-scripts/sdlc/route-sdlc/sdlc.test.ts` exits 0.
- `pnpm dev build` regenerates `skills/sdlc/route-sdlc/scripts/sdlc.mjs` with the realpath entrypoint and root parsing changes; no generated drift.
- `pnpm dev sdlc check --ticket 71` exits 0 after record, spec, and implement gates are re-recorded for this revision.
- Fresh review round 2 runs four lenses and judge against the fix commit and writes `docs/reports/review-change-71-sdlc-stage-record-round-2.report.json`.

## Docs and generated updates

- `docs/specs/2026-12-30-sdlc-stage-record.md` status becomes `superseded` after this revision passes its check; ticket #71 links this revision.
- `skills/sdlc/route-sdlc/scripts/sdlc.mjs` regenerated bundle.
- `skills/sdlc/release-change/SKILL.md` updated step 4.

## Rollback and stop points

- Revert the fix commit and report commit independently; prior spec and review round 1 report remain documentation.
- Stop if any fix requires changing approved plan behavior, the v1 trust boundary, PR workflow model, ReportSchema, or rejected findings S1/S2.
- Stop if a gate rule fix conflicts with the prior spec test assertions outside the listed test updates and cannot be reconciled mechanically.

## Open gaps

`None`
