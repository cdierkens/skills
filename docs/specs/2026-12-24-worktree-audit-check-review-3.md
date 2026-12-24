---
title: Worktree audit check review 3 fixes
status: active
date: 2026-12-24
Supersedes: docs/specs/2026-12-24-worktree-audit-check-review-2.md
---

# Worktree audit check review 3 fixes

## Source

- Ticket: https://github.com/cdierkens/skills/issues/57
- Plan: `docs/plans/2026-12-24-worktree-audit-check.md`
- Prior active spec: `docs/specs/2026-12-24-worktree-audit-check-review-2.md`
- Review round 3: `docs/reports/review-change-worktree-audit-check-round-3.report.json` (A1 and A2 low findings; human authorized one more narrow fix and fresh review beyond cap)

## Change summary

Address low findings A1 and A2 without behavior or scope expansion:

- A1: move `onCanonicalize` invocation into `canonicalizePath` itself so the test counts actual canonicalization calls rather than a callback in the audit loop. Pass `options.onCanonicalize` to every `canonicalizePath` call in audit, root resolution, and link inspection.
- A2: make `resolvePathWithSymlinks` return an explicit resolution result with `issue: null | "loop" | "unreadable"` instead of swallowing non-NotFound filesystem errors or returning a non-canonical path after the 40-expansion cap. Surface unreadable and loop issues as failures in root, worktree, and link-target handling.

## Code touchpoints

- **`src/core/worktree.ts`**
  - Define `ResolvedPath { path: string; issue: null | "loop" | "unreadable" }`.
  - `resolvePathWithSymlinks` returns `Effect<ResolvedPath, never, FileSystem.FileSystem | Path.Path>`:
    - `lstat` NotFound appends the segment and continues (missing/dangling components).
    - `lstat` error other than NotFound returns `{ path: candidate, issue: "unreadable" }`.
    - Symlink `readLink` error returns `{ path: candidate, issue: "unreadable" }`.
    - When a symlink is encountered at `expansions >= 40`, return `{ path: candidate, issue: "loop" }`.
    - Successful completion returns `{ path: resolvedPath, issue: null }`.
  - `canonicalizePath(targetPath, followFinalSymlink = true, onCanonicalize?)` calls `onCanonicalize?.(targetPath)` at its start and delegates to `resolvePathWithSymlinks`, returning `ResolvedPath`.
  - Remove `options.onCanonicalize?.(entry.path)` from the audit loop; pass `options.onCanonicalize` into every `canonicalizePath` call in `resolveRoot`, `auditWorktrees`, and `inspectLinks`.
  - Root override resolution with `resolvePathWithSymlinks(main, override.value, false)`:
    - `issue: "loop"` -> stderr `fail worktree-root: <resolved-path> symlink loop` with `remediation: replace the symlink loop with a real directory path`; return root with `ignoreCheckEnabled: false` so audit exits 1.
    - `issue: "unreadable"` -> `failUnreadable(state, "worktree-root: <resolved-path> unreadable", resolved.path)`; return root with `ignoreCheckEnabled: false`, exit 1.
    - `issue: null` -> normal containment check; outside gives existing `Worktree root escapes repository` failure.
  - Root/default fallback canonicalize calls use the returned path and if `issue !== null` emit the corresponding root failure before returning.
  - Linked worktree entries store `resolutionIssue` from `canonicalizePath(entry.path)` with `onCanonicalize`; in `inspectWorktrees`, a non-null issue emits stderr `fail worktree <path>: unreadable` with permission remediation and continues (does not classify clean/dirty).
  - Link target directory canonicalization checks resolution issue and emits `fail link-target <target> <path>: unreadable` with permission remediation on non-null issue. Link target path resolution with `resolvePathWithSymlinks(canonicalDir, linkValue.value, true)` marks target unreadable when issue non-null instead of continuing with a lexical path.
  - No change to output lines otherwise; helper emitters and shell quoting remain.

- **`src/core/worktree.test.ts`**
  - Update canonicalize-once test to use callback counts: assert `counts.get(one) === 1` and `counts.get(two) === 1` for the actual worktree path calls (callback now invoked inside canonicalizePath); keep link/worktree output assertions.
  - Add unreadable root component fixture: repo directory `locked/inner`, `chmod 000` on `locked`, AGENTS `Worktree root: locked/inner/wts`; run audit, restore `locked` to 0755 immediately after, assert stderr `fail worktree-root: <locked>/inner unreadable` and `remediation: check permissions on <locked>/inner`, exit 1.
  - Add symlink loop root fixture: repo symlink `loop -> loop`, `.gitignore` includes `/.worktrees/` and `/loop`, AGENTS `Worktree root: loop/wts`; audit terminates promptly, asserts stderr `fail worktree-root: <repo>/loop symlink loop` and `remediation: replace the symlink loop with a real directory path`, exit 1.
  - Add link target resolution issue fixture: target dir contains `evil` symlink loop (`evil -> evil`) and shipped `alpha -> evil/file`; audit asserts stderr `fail link-target claude <dir>: unreadable` plus permission remediation, exit 1, and no `ok` line.
  - Add linked worktree resolution issue fixture: `.worktrees/loop` self-symlink and a fake `CommandRunner` `git worktree list --porcelain` listing it as a linked worktree; audit asserts stderr `fail worktree <path>: unreadable` plus permission remediation, exit 1, no clean/dirty `info worktree` line for it, and later link-target sections still run.
  - Add target-directory canonicalization failure fixture: `chmod 000` on a fake home directory (restored immediately after audit) so `~/.claude/skills` lstat/canonicalization encounters an unreadable intermediate `.claude`; audit `--target claude` asserts stderr `fail link-target claude <home>/.claude: unreadable` plus `remediation: check permissions on <home>/.claude`, exit 1, no `absent` or `ok` line.
  - Update existing expected lines only for any new paths/statuses.

## Data and interface shapes

- `ResolvedPath = { path: string; issue: null | "loop" | "unreadable" }`.
- `canonicalizePath(targetPath, followFinalSymlink = true, onCanonicalize?)` returns `ResolvedPath`; hook called exactly once per canonicalizePath invocation.
- New root loop failure line: `fail worktree-root: <path> symlink loop` + `remediation: replace the symlink loop with a real directory path` on stderr.
- Unreadable root/worktree/link-target lines reuse existing unreadable format and permission remediation on stderr.
- No CLI flags, output shapes, report schema, or files outside worktree code/tests/spec change.

## Test cases

1. Canonicalize-once hook observes actual calls: with two worktrees `one` and `two`, `onCanonicalize` counts for `one` and `two` each equal 1; adding duplicate canonicalization would increment count.
2. Unreadable intermediate root path (`locked/inner` with `locked` chmod 000) emits stderr root `locked/inner unreadable` failure and permission remediation, no stack trace, exit 1; permissions restored immediately after audit.
3. Symlink loop root (`loop -> loop`) terminates and emits stderr symlink loop failure with remediation, exit 1.
4. Link target resolution issue (`evil -> evil`, `alpha -> evil/file`) emits link-target unreadable stderr failure, exit 1, no `ok` line.
5. Linked worktree resolution issue (`.worktrees/loop` self-symlink via fake porcelain list) emits stderr worktree unreadable failure with remediation, exit 1, no clean/dirty info line, later link sections continue.
6. Target-directory canonicalization issue (fake home chmod 000 with `.claude/skills` target) emits stderr `link-target claude <home>/.claude: unreadable` and permission remediation, exit 1, no absent/ok line; permissions restored immediately after audit.
7. Existing targeted 60-test suite plus these 2 new tests passes with 62 tests total.

## Verification commands

```bash
pnpm vitest run src/core/worktree.test.ts src/core/worktree-command.test.ts src/core/readme.test.ts src/core/docs-site.test.ts
pnpm dev worktree --bogus
pnpm dev worktree --check
pnpm check
```

## Docs and generated updates

- Update `src/core/worktree.test.ts`; no docs copy changes expected beyond existing spec/changelog reports.

## Rollback and stop points

- Revert this fix commit and restore review-2 active if abandoned; no data/migration/external side effects.
- Stop and return to planning if surfacing resolution errors changes approved read-only/error-event behavior beyond the lines above, or if a symlink loop cannot be bounded safely.

## Open gaps

None.
