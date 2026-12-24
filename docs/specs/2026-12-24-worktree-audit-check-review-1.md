---
title: Worktree audit check review fixes
status: superseded
date: 2026-12-24
Supersedes: docs/specs/2026-12-24-worktree-audit-check.md
---

# Worktree audit check review fixes

## Source

- Ticket: https://github.com/cdierkens/skills/issues/57
- Plan: `docs/plans/2026-12-24-worktree-audit-check.md`
- Prior spec: `docs/specs/2026-12-24-worktree-audit-check.md`
- Plan check: `docs/reports/challenge-artifact-plan-2026-12-24-worktree-audit-check-round-4.report.json`
- Prior spec check: `docs/reports/challenge-artifact-spec-2026-12-24-worktree-audit-check-round-3.report.json`
- Review findings: `docs/reports/review-change-worktree-audit-check-round-1.report.json` (F1-F13)

## Change summary

Address all accepted review findings within approved plan behavior and scope. No new human approval is required for review-fix changes that stay inside the plan; this revision still passes the spec challenge before becoming active.

- F1: wrap shipped-skill discovery in the audit error-to-event path so read failures emit stderr failure/remediation and never escape to `runCli` as a stack trace.
- F2: follow a symlinked global target directory and audit the readable directory instead of reporting it unreadable.
- F3: recheck worktree root containment after canonical path resolution so an intermediate symlink cannot escape the repository.
- F4: fix path containment so names beginning with `..` but not equal to `..` or `../` are inside.
- F5: apply worktree classification precedence missing, then prunable, then unreadable, then readable; reconcile the regular-file unreadable test with a non-prunable fixture.
- F6: document runnable `pnpm dev worktree --check [--target <name>]...` in `docs/PLAN.md`.
- F7: document README failure versus informational policy and exit behavior.
- F8: add required outside-root worktree and regular-file worktree unreadable tests.
- F9: add read-only snapshot assertions for failing audit paths as well as clean ones.
- F10: parse status with `-z` so report artifact paths with spaces or non-ASCII characters are classified correctly and not quoted.
- F11: treat a shipped-ID symlink targeting the canonical expected root as a worktree-root link hazard with owning path equal to the root.
- F12: canonicalize and sort linked worktrees once, then pass the same resolved entries to worktree and link inspection.
- F13: shell-quote dynamic values in remediation commands so paths with spaces and refs with shell metacharacters are safe and executable.

## Code touchpoints

- **`src/core/worktree.ts`**
  - Add exported or internal `shellQuote(value: string): string`. Return `value` unchanged when it matches `/^[A-Za-z0-9_./:@%+=,-]+$/`; otherwise wrap in single quotes and escape each `'` as `'\''` (TS replacement `value.replaceAll("'", "'\\''")`). Add `shellSingleQuote(value: string): string` that always returns a single-quoted POSIX word with embedded `'` escaped as `'\''`.
  - Apply `shellQuote` to every dynamic path, branch, and root value inserted into remediation commands and advisory/manual remediation text: default-branch remediation (`git -C <main> remote set-head origin -a`), switch remediations, status review hint, worktree outside/missing/prunable/unlock/prune remediations, root invalid/non-dir/not-ignored append line, link `cd <main> && pnpm dev link --force --target <target>` (target validated enum but quote consistently), and any other dynamic path in remediation lines. For the `.gitignore` append instruction, render `append ${shellSingleQuote(`/${root.relativePath}/`)} to ${shellQuote(path.join(main, ".gitignore"))}` so the root segment stays visibly quoted and the destination path is safely quoted; simple values keep the existing `append '/.worktrees/' to <repo>/.gitignore` output. Simple values such as `/Users/chris/...`, `.worktrees`, `main`, and `claude` remain unquoted with `shellQuote`, preserving existing pinned output.
  - Fix `isInside` to `relative.length > 0 && relative !== ".." && !relative.startsWith(\`..${path.sep}\`) && !path.isAbsolute(relative)`. Add `containsOrEqual(child, parent, path)` = `child === parent || isInside(child, parent, path)`.
  - Root resolution in `resolveRoot`:
    - After computing canonical root for an existing directory or canonicalizing a missing root, verify `isInside(canonicalPath, main, path)`. If false, set `ignoreCheckEnabled: false`, emit stdout `fail worktree-root: Worktree root escapes repository` with the pinned override remediation, and return `{ canonicalPath, ignoreCheckEnabled: false, relativePath: normalizeRelative(path.relative(main, canonicalPath), path) }`. It does not fall back to default `.worktrees`; downstream worktree containment and link ownership use that escaped canonical path, and the audit exits 1. This catches intermediate symlinks that escape after lexical check, including intermediate symlinks whose final target path is missing.
    - Make the lexical pre-check remain, but canonical containment is authoritative.
  - `inspectWorktrees`:
    - Accept already-resolved linked worktree entries `{ canonicalPath, entry }[]` sorted by canonical path. Remove the per-call canonicalization loop.
    - Order classification: if `lstat` fails NotFound -> `missing`/`missing (locked)`; other lstat error -> stderr `unreadable`; else if `entry.prunable` -> stdout `prunable`/`prunable (locked)` before non-directory checks; else if `lstat` type is not Directory -> stderr `unreadable`; else run status and classify clean/dirty. Status nonzero/spawn error -> stderr `unreadable`.
    - A regular-file worktree path without a `prunable` marker is unreadable; a prunable path that happens to be a file reports prunable.
  - `inspectLinks`:
    - Wrap `getShippedSkills(main)` in `attempt`. On failure, emit stderr `fail link-target shipped-skills <canonical-main>/skills: unreadable` then `remediation: check permissions on <canonical-main>/skills`, increment failure count, skip target processing, keep earlier events, and return exit 1. Do not propagate `PlatformError`.
    - For each target, resolve/canonicalize with `realPath`/`stat` semantics so a symlink target directory to a readable directory is audited. Missing path or dangling symlink target (`NotFound`) -> stdout `info link-target <target> <canonical-dir> absent`; unreadable or non-directory target -> stderr `fail link-target <target> <canonical-dir>: unreadable` plus remediation; readable directory -> inspect shipped-ID symlink entries.
    - Use `containsOrEqual` for linked worktree ownership and root hazards. If target equals root, owning path is `<canonical-root>`; if under root, first segment fallback as before. Add tests.
    - Parse untracked status with `git --no-optional-locks status --porcelain=v1 -z --untracked-files=all`. Split stdout on NUL; ignore empty records; skip the extra old-path record after a rename/copy status record whose code starts with `R` or `C`; records starting `?? ` use raw path after `?? ` for normalized report regex; all other status records increment tracked count. Do not unquote C-style strings because `-z` outputs raw paths.
  - Simplify `auditWorktrees` and `src/core/worktree-command.ts` return types to `Effect.Effect<..., never, FileSystem.FileSystem | Path.Path | R>` once all PlatformError paths are absorbed into events; remove unused `PlatformError` imports where allowed. Keep `WorktreeAuditOptions` and `WorktreeCommandOptions` signatures otherwise.
  - In `auditWorktrees`, canonicalize and sort linked entries once, build `linkedPaths`, and pass the resolved list to `inspectWorktrees` and `inspectLinks`.
  - Status command args for main and worktree use `--porcelain=v1 -z --untracked-files=all`; generic git failure rendering continues to use logical args without internal `-C`.

- **`src/core/worktree.test.ts`**
  - Add/update tests listed in Test cases below. Fixture commits keep local commit signing disabled.
  - For target directory symlink test, create real target dir and symlink home target path to it.
  - For escaping intermediate symlink root test, create repo `linked -> outsideDir`, outside `wts` dir, AGENTS `Worktree root: linked/wts`; assert stdout root escape failure, no generic git check-ignore failure.
  - For `..` name tests, use two separate fixtures: (a) default root with linked worktree `.worktrees/..feat` and no override; (b) override `Worktree root: ..wts` with `.gitignore` containing `/..wts/` and no linked worktrees or a linked worktree at `..wts/..feat`; assert each audit is contained and exits 0 when otherwise clean.
  - For quoted report artifacts, add main repo files `docs/reports/my report.report.json` and `docs/reports/ü.report.json`; assert `info report-artifact` with raw names, `info main-checkout clean`, exit 0. Add a linked worktree with same kind of report artifact only; assert clean info line.
  - For target equal root, symlink a shipped skill ID to `<canonical-root>` itself; assert `fail link <target> <link-path>: points into worktree <canonical-root> (target <canonical-root>)` and remediation.
  - For shell quoting, require both a branch-metacharacter fixture and a space-path fixture with exact quoted output for every executable remediation template: `remote set-head`, `switch`, `status --short`, `worktree prune`, `worktree unlock ... && ... prune`, `cd ... && pnpm dev link --force --target <target>`, and the `.gitignore` append line using `shellSingleQuote` for the root and `shellQuote` for the destination path. Assert safe temp paths without spaces remain unquoted matching existing tests.
  - For shipped skills unreadable, make the temp repo `skills` directory unreadable with `chmodSync(skillsDir, 0o000)` restored in cleanup/finally; audit asserts stderr `fail link-target shipped-skills <repo>/skills: unreadable`, stderr remediation, preserves earlier stdout events, exit 1, and no stack.
  - Add outside-root worktree test with sibling temp dir outside repo; assert exact outside failure/remediation and exit 1.
  - Add regular-file worktree test using fake `CommandRunner` returning porcelain list with an existing regular file path and no prunable marker; assert stderr `fail worktree <path>: unreadable`, remediation, exit 1, and later sections continue.
  - Extend read-only snapshot test to snapshot before/after a failing audit (for example dirty/off-default checkout and/or missing worktree plus link into worktree), asserting identical repo, `.git`, home, and `git worktree list` snapshots and exit 1.
  - Update existing status fake-runner expectations to include `-z` where they assert exact status args; status failure fixture still matches `--no-optional-locks` and `status`.

- **Docs and copy**
  - `docs/PLAN.md`: change CLI block line `pnpm worktree --check [--target <name>]...` to `pnpm dev worktree --check [--target <name>]...`.
  - `README.md`: extend worktree audit paragraph to state the failure/info policy and exit codes: info-only exit 0 for clean/dirty/locked/merged worktree state and exact untracked report artifacts; exit 1 for failures such as off-default main checkout, tracked or unrelated dirt, invalid/unignored root, nonstandard/missing/unreadable worktrees, unreadable link targets/skills, or shipped links pointing into worktrees; read errors and usage errors go to stderr; no mutation.
  - Update README test assertions in `src/core/readme.test.ts` for the new policy wording (for example `exit 0`/`exit 1`, `informational`, `stderr`).
  - Verify site getting-started/reference copy remains consistent; no new site copy beyond existing worktree row/paragraph is required unless tests need exact wording.

## Data and interface shapes

- `shellQuote` output:
  - Safe regex `/^[A-Za-z0-9_./:@%+=,-]+$/` leaves value unchanged.
  - Unsafe values use POSIX single quotes; embedded single quotes become `'\''`. Example `foo;bar` renders `'foo;bar'`; `/tmp/repo with space` renders `'/tmp/repo with space'`; `x$(id)` renders `'x$(id)'`.
- `shellSingleQuote` output: always single-quoted; `/.worktrees/` renders `'/.worktrees/'`; a root with `'` escapes it as `'\''`. The not-ignored remediation path uses `shellSingleQuote("/<relative>/")` and `shellQuote(path.join(main, ".gitignore"))`.
- New stderr failure row: `fail link-target shipped-skills <canonical-main>/skills: unreadable` plus `remediation: check permissions on <canonical-main>/skills`.
- Status parsing uses `-z`; untracked raw path after `?? ` is tested against `^docs/reports/[^/]+\.report\.json$` after separator normalization.
- Containment helpers: `isInside` uses relative length > 0, not `..` or `../` prefix, not absolute; `containsOrEqual` adds equality.
- Effect error channels for `auditWorktrees` and `runWorktreeCommand` are `never`; all git/filesystem failures are events.

## Test cases

1. **Shipped skills read error is an event, not a stack trace.** Make `skills/` unreadable in a temp repo (chmod 000 restored afterward). Assert audit exit 1, stdout still contains prior lines such as `info repository`, `info main-checkout branch`, `info main-checkout clean`, stderr equals the shipped-skills unreadable failure and remediation, and no `PlatformError` or stack text. Fails before fix because error escapes and stdout is empty.
2. **Symlinked target directory is audited.** Symlink `home/.claude/skills` to a real directory with no shipped links. Audit `--target claude` exits 0 with `info link-target claude <real-dir> ok` (not unreadable). Fails before fix. Also create a dangling `home/.agents/skills` symlink to a missing directory; audit `--target agents` prints `info link-target agents <home>/.agents/skills absent` and does not fail.
3. **Intermediate symlink root escape.** Repo contains `linked -> outside` and outside has `wts`; AGENTS has `Worktree root: linked/wts`. Audit stdout contains `fail worktree-root: Worktree root escapes repository` and pinned remediation, no generic `fail git check-ignore`, exit 1. Also test lexical `../escape` remains rejected. Add a fixture where `linked -> outside` exists but `outside/wts` does not yet exist; canonicalizing the missing root must resolve through the intermediate symlink and still reject with `Worktree root escapes repository`.
4. **Dot-dot-prefixed names remain contained.** Use two separate fixtures: (a) default root with linked worktree `.worktrees/..feat` and no override; (b) AGENTS override `Worktree root: ..wts` with `.gitignore` containing `/..wts/` and either no linked worktrees or a linked worktree at `..wts/..feat`. Both audit as contained and exit 0 when clean. Do not combine default-root `.worktrees/..feat` with override `..wts`. Fails before fix due prefix check.
5. **Prunable precedence.** Fake runner porcelain entry with existing regular-file path plus `prunable` marker reports `fail worktree <path>: prunable` (or locked variant) on stdout, not unreadable stderr. A fake/real regular-file worktree path without prunable marker reports stderr `fail worktree <path>: unreadable` + remediation and exit 1, with later sections continuing.
6. **Quoted report artifact paths and rename parsing.** Main repo untracked `docs/reports/my report.report.json` and `docs/reports/ü.report.json` produce raw `info report-artifact` lines, `info main-checkout clean`, exit 0. Linked worktree with only such untracked report file reports clean. Fails before fix because porcelain quotes paths and marks dirt. Staged rename fixture: `git mv old.txt new.txt` plus untracked `docs/reports/my report.report.json`; audit reports `fail main-checkout: 1 tracked change(s), 0 unrelated untracked file(s)` and still prints `info report-artifact docs/reports/my report.report.json`, proving the `-z` parser skips the rename old-path record without losing following report artifacts.
7. **Target equal to root is a hazard.** Shipped-ID symlink points to `<repo>/.worktrees` exactly. Assert `info link-target ... 1 worktree link(s)`, `fail link ...: points into worktree <root> (target <root>)`, remediation, exit 1.
8. **Shell-quoted remediation commands.** Use explicit fixtures, each asserting exact quoted lines:
   - (a) branch-metachar fixture: repo with normal path, a local branch `'foo;bar'`, and `refs/remotes/origin/HEAD` resolving to `origin/foo;bar` while the main checkout remains on `main`. Audit asserts `fail main-checkout: branch main, expected foo;bar` and `remediation: git -C <repo> switch 'foo;bar'`. Execute the printed switch command through `/bin/sh -c` and assert it switches to branch `foo;bar` without `bar` being run or a shell syntax error.
   - (b) space-path fixture: repo directory path containing spaces; drive separate audit states and assert exact quoted lines: missing `origin/HEAD` -> `git -C '<repo path with space>' remote set-head origin -a`; main on branch `feature/work` -> `git -C '<repo path with space>' switch main`; dirty main -> `review with git -C '<repo path with space>' status --short; ...`; missing unlocked worktree -> `git -C '<repo path with space>' worktree prune`; locked missing worktree at a path containing the space path -> `git -C '<repo path with space>' worktree unlock '<worktree path with space>' && git -C '<repo path with space>' worktree prune`; shipped-ID link symlink into that worktree -> `cd '<repo path with space>' && pnpm dev link --force --target claude`; unignored special root path `Worktree root: custom root/wts` -> `append '/custom root/wts/' to '<repo path with space>/.gitignore'`.
   - Assert safe temp paths without spaces remain unquoted matching existing tests and that shell quoting preserves safe execution without metacharacter expansion.
9. **Outside-root and regular-file tests exist.** Real linked worktree created outside expected root asserts `fail worktree <path>: outside <root>` + advisory remediation + exit 1. Regular-file worktree fixture asserts stderr unreadable. Both fail before fix/tests.
10. **Failing audit read-only snapshots.** Snapshot repo files, `.git`, fake home symlinks, and `git worktree list --porcelain` before and after a failing audit (off-default branch/dirty/missing worktree/link into worktree). Assert identical snapshots and exit 1. Extends existing clean snapshot test.
11. **Canonicalize once.** With multiple linked worktrees, fake filesystem probe/runner or spy confirms each worktree path canonicalization happens once and both worktree and link sections report the same canonical paths. Fails before fix if duplicate pass still present.
12. **Docs copy.** `docs/PLAN.md` contains `pnpm dev worktree --check [--target <name>]...` and does not contain `pnpm worktree --check`; README asserts failure/info policy and exit/stderr wording; existing README/docs-site tests pass.

## Verification commands

```bash
pnpm vitest run src/core/worktree.test.ts src/core/worktree-command.test.ts src/core/readme.test.ts src/core/docs-site.test.ts
pnpm dev worktree --bogus
pnpm dev worktree --check
pnpm check
```

Expected outcomes:

- Targeted suite passes all updated/new tests.
- `pnpm dev worktree --bogus` exits 1 with CLI error/remediation lines and no stack trace.
- `pnpm dev worktree --check` in this repo exits 1 on current drift and leaves git status/worktree list unchanged; current repo still reports off-default branch, missing `.worktrees/` ignore, outside-root worktrees, and main dirt with report artifacts listed separately.
- `pnpm check` exits 0 with 24+ test files and tests passing, lint, typecheck, site typecheck, docs build, build, validate, catalog check, and generated freshness.

## Docs and generated updates

- `docs/PLAN.md`, `README.md`, `src/core/readme.test.ts`, and any docs-site assertions affected by copy updates.
- `GLOSSARY.md` unchanged; no generated catalog, site JSON, skill bundles, or new skill IDs expected.

## Rollback and stop points

- Roll back the fix commit and restore prior spec active only if fixes are abandoned; no data/migrations/secrets involved.
- Stop and return to `write-plan` if a fix would change approved behavior or scope, especially if shell quoting cannot preserve existing simple-value output, if target symlink following changes absent/unreadable semantics beyond this revision, or if the `-z` porcelain parser needs rename handling beyond skipping old rename/copy records.
- Stop if spec challenge finds a gap or low confidence; do not implement before this revision becomes active.

## Open gaps

None.
