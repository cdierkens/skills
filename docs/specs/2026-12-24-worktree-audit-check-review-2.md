---
title: Worktree audit check review 2 fixes
status: superseded
date: 2026-12-24
Supersedes: docs/specs/2026-12-24-worktree-audit-check-review-1.md
---

# Worktree audit check review 2 fixes

## Source

- Ticket: https://github.com/cdierkens/skills/issues/57
- Plan: `docs/plans/2026-12-24-worktree-audit-check.md`
- Prior active spec: `docs/specs/2026-12-24-worktree-audit-check-review-1.md`
- Review round 2: `docs/reports/review-change-worktree-audit-check-round-2.report.json` (accepted J1-J8; rejected AM2)

## Change summary

Address accepted round-2 findings J1-J8 within approved plan behavior and scope. No new human approval needed; this revision passes the spec challenge before becoming active.

- J1: add explicit `--` to switch remediations so dash-prefixed branch names cannot inject git options.
- J2: resolve link targets with component-wise symlink traversal so `symlink/..` is resolved with filesystem semantics rather than lexical collapse before lookup.
- J3: add missing required tests for regular-file plus prunable precedence and canonicalize-once verification.
- J4: preserve trailing spaces in worktree paths parsed from `git worktree list --porcelain`.
- J5: resolve dangling intermediate symlinks in worktree root overrides so canonical containment catches root escapes instead of emitting generic check-ignore failures.
- J6: extract repeated unreadable and prune remediation helpers to remove duplicated inline emitters.
- J7: add a docs/PLAN.md test asserting the runnable `pnpm dev worktree --check [--target <name>]...` command and absence of `pnpm worktree --check`.
- J8: assert link-target sections continue after a regular-file worktree unreadable failure.

## Code touchpoints

- **`src/core/worktree.ts`**
  - Add `resolvePathWithSymlinks(base, target, followFinalSymlink)`: walks path components, follows symbolic links via `lstat`/`readLink` with a 40-expansion cap, preserves `..` after symlink expansion, handles relative and absolute link targets, and returns the resolved path even when later components are missing.
  - Use it for root override candidates with `followFinalSymlink: false` so final symlink roots still fail non-directory detection, and for link target paths with `followFinalSymlink: true` so symlink-then-`..` resolves into the worktree correctly. Canonicalize missing paths through the same resolver.
  - Add optional `onCanonicalize?: (targetPath: string) => void` to `WorktreeAuditOptions` and call it once per linked worktree entry during the single canonicalization pass in `auditWorktrees`.
  - `parsePorcelain`: do not `trimEnd()` lines; preserve raw `worktree ` path trailing spaces while handling blank separators and `\r?\n`.
  - Switch remediations: `git -C ${shellQuote(main)} switch -- ${shellQuote(defaultBranch)}` for detached and wrong-branch paths.
  - Add local helpers `failUnreadable(state, line, targetPath)` and `pruneRemediation(main, worktreePath, locked)`; use them in `inspectWorktrees` and `inspectLinks` instead of duplicated inline `fail(...)` blocks.
  - `inspectLinks`: resolve symlink target with `resolvePathWithSymlinks(canonicalDir, linkValue.value, true)` instead of `path.resolve` + canonicalize.
  - `inspectWorktrees`: classification remains missing, prunable (checked before non-directory), unreadable, readable; use helper emitters.
- **`src/core/worktree.test.ts`**
  - Update existing switch remediation assertions to include `switch --`.
  - Add dash-branch fixture (`refs/remotes/origin/--detach`) asserting `remediation: git -C <repo> switch -- --detach` and executing it switches to branch `--detach` instead of detaching HEAD.
  - Add symlink target fixture: target dir contains non-shipped `evil -> <worktree>/sub` and shipped `alpha -> evil/../skills/meta/alpha`; assert failure owning `<worktree>` and target `<worktree>/skills/meta/alpha`.
  - Add dangling intermediate symlink root fixture: `linked -> outside-missing`, `AGENTS.md Worktree root: linked/wts`, `.gitignore /linked/wts/`; assert stdout root escape failure and no generic check-ignore failure.
  - Add trailing-space worktree path fixture under `.worktrees/trail `; assert exact worktree info line with trailing space and exit 0.
  - Add canonicalize-once fixture with two linked worktrees and a link into one; `onCanonicalize` counts each raw path once, worktree lines use both canonical paths, link failure owning path matches the worktree path.
  - Change prunable precedence fixture paths to existing regular files (create `.worktrees` dir then write files) so prunable wins over unreadable; keep regular-file no-prunable fixture asserting stderr unreadable.
  - Regular-file fixture asserts trailing `info link-target agents <home>/.agents/skills absent` and `claude` lines to prove later sections continue.
  - Update status fake-runner status assertion if needed for `-z`; existing targeted tests remain.
- **`src/core/readme.test.ts`**
  - Add test reading `docs/PLAN.md`, asserting it contains `pnpm dev worktree --check [--target <name>]...` and does not contain `pnpm worktree --check`.

## Data and interface shapes

- Switch remediation exact template: `git -C <quoted-main> switch -- <quoted-default>`.
- Root/glob validation: symlink traversal resolver returns absolute resolved path; `followFinalSymlink: false` leaves final base component for lstat rejection.
- Link target resolution: `resolvePathWithSymlinks(canonicalDir, rawLinkValue, true)`; no lexical `path.resolve` collapse of `..` across symlink components.
- Worktree porcelain path parsing preserves all characters after `worktree ` except `\r`/`\n`.
- Optional test hook `WorktreeAuditOptions.onCanonicalize` receives each raw linked worktree path once per audit.

## Test cases

1. Dash-prefixed branch switch remediation uses `--`; executing printed command leaves `symbolic-ref --short HEAD` at branch `--detach`.
2. Symlink target with `evil/../skills/meta/alpha` where `evil` points into a linked worktree fails as points into that worktree.
3. Dangling intermediate symlink root parent reports `fail worktree-root: Worktree root escapes repository`, no generic check-ignore error, exit 1.
4. Trailing-space worktree path `.worktrees/trail ` appears intact in info line and exit 0.
5. Canonicalize-once test with two linked worktrees counts each raw path once; both worktree and link sections use the same canonical paths.
6. Prunable precedence fixture uses existing regular files plus prunable markers; stdout reports prunable/prunable (locked), not unreadable stderr. Regular-file without prunable reports unreadable stderr and later link-target absent lines still appear.
7. docs/PLAN.md test asserts runnable command present and `pnpm worktree --check` absent.
8. All earlier tests remain passing with quoted switch commands updated to `switch --`.

## Verification commands

```bash
pnpm vitest run src/core/worktree.test.ts src/core/worktree-command.test.ts src/core/readme.test.ts src/core/docs-site.test.ts
pnpm dev worktree --bogus
pnpm dev worktree --check
pnpm check
```

Expected outcomes: targeted suite passes; CLI usage errors stay two stderr lines with no stack; current repo audit still exits 1 on drift and leaves status/worktree list unchanged; `pnpm check` exits 0 with 24 test files and all tests passing.

## Docs and generated updates

- Update `src/core/worktree.test.ts` and `src/core/readme.test.ts`.
- No further README/docs/PLAN copy changes required beyond review-1 docs; no generated catalog/site JSON/skill bundle changes.

## Rollback and stop points

- Revert the fix commit and restore review-1 spec active if fixes abandoned; no migrations, secrets, or external data.
- Stop and return to planning if symlink component traversal requires broad filesystem semantics beyond this audit, or if switch `--` or path resolution changes approved behavior unexpectedly.
- Stop if spec challenge finds a gap or low confidence.

## Open gaps

None.
