---
title: Read-only worktree audit check
status: superseded
date: 2026-12-24
---

# Read-only worktree audit check

## Source

- Ticket: https://github.com/cdierkens/skills/issues/57
- Plan: `docs/plans/2026-12-24-worktree-audit-check.md`
- Plan challenge: `docs/reports/challenge-artifact-plan-2026-12-24-worktree-audit-check-round-4.report.json` (pass, confidence 88)
- Glossary: `GLOSSARY.md` (`Worktree root`, `Worktree audit check`)
- ADRs: ADR 0004 single-package Effect CLI, ADR 0010 Effect guardrails and lint

## Change summary

Add a read-only root CLI command, `pnpm dev worktree --check [--target <name>]...`, that audits the repository's main checkout, worktree root and ignore rule, registered linked worktrees, exact report artifacts, and global shipped-skill links. It prints deterministic `info`, `fail`, and `remediation:` lines, exits 0 for clean or info-only results and 1 for failures or usage errors, and changes no files, git metadata, links, or tracker state.

No worktree creation, removal, pruning, unlocking, ignore edits, branch changes, link writes, or JSON output are added in this slice.

## Code touchpoints

1. **`src/core/worktree.ts`** (new module)
   - Import `Effect`, `FileSystem`, `Path`, `PlatformError` from `effect`; `getShippedSkills` from `./discovery`; `defaultTargetNames`, `resolveTargetDir`, `targetNames`, `type TargetName` from `./link`; `type CommandRunner` from `./tracker/types`; `type ChildProcessSpawner` from `effect/process/ChildProcessSpawner` if the runner type needs it.
   - Define `WorktreeEvent { line: string; stream: "stdout" | "stderr" }` and `WorktreeAuditResult { events: WorktreeEvent[]; exitCode: number }`.
   - Define `WorktreeAuditOptions<R = never> { cwd: string; homeDir: string; run: CommandRunner<R>; targets: readonly TargetName[] }`.
   - Export `auditWorktrees<R = never>(options: WorktreeAuditOptions<R>): Effect.Effect<WorktreeAuditResult, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path | R>`.
   - Implement read-only git helpers using `options.run("git", [...args], { cwd })` with `--no-optional-locks` on status commands. Commands used: `rev-parse --is-inside-work-tree`, `worktree list --porcelain`, `symbolic-ref --short refs/remotes/origin/HEAD`, `branch --show-current`, `--no-optional-locks status --porcelain=v1 --untracked-files=all`, `check-ignore -q -- <root>/`, `merge-base --is-ancestor <head> <local-default>`, and `merge-base --is-ancestor <head> refs/remotes/origin/<default>`.
   - Resolve the main checkout from the first `worktree` line of `git worktree list --porcelain`, not from `cwd`. Use `-C <main>` when invoking main-checkout commands, but format generic git failure lines from logical command args without the internal `-C <main>` selector; render check-ignore with the repo-relative root. Read `<main>/AGENTS.md` and `<main>/.gitignore` from the main checkout.
   - Implement canonical path helpers using `FileSystem.realPath` for existing paths, and lexical resolution against the canonical main checkout or nearest existing ancestor for missing paths. Implement containment with `Path.relative` and path separator checks; never use raw string prefix checks.
   - Parse `AGENTS.md` lines whose trimmed text starts with `Worktree root:`. Take the value after the colon, trim whitespace, strip one pair of surrounding backticks if present, then reject with these exact reason strings: multiple lines -> `duplicate Worktree root line`; empty -> `empty Worktree root value`; absolute -> `absolute Worktree root path`; escaping canonical main checkout -> `Worktree root escapes repository`. Default root is `.worktrees`.
   - Resolve the expected root lexically inside canonical main first, then call `lstat` on that lexical path before any `realPath` call. If `lstat` reports `File` or `SymbolicLink`, emit `fail worktree-root: <lexical-root> is not a directory` and its manual remediation. Only a real directory is canonicalized with `realPath`. This rejects a symlink root even when it points to a directory. `lstat`/`stat` permission errors other than `NotFound` emit `fail worktree-root: <path> unreadable` on stderr with `remediation: check permissions on <path>`.
   - Parse `git worktree list --porcelain` entries: `worktree <path>`, `HEAD <sha>`, `branch <ref>`, `detached`, `locked` with optional reason after a space, and `prunable` with optional reason after a space. The first entry is the main checkout; remaining entries are linked worktrees. Classify a linked worktree path in this precedence order: `missing` when `lstat` returns `NotFound`; `prunable` when the porcelain entry has a `prunable` marker and the path exists; `unreadable` when the path is not a directory, cannot be read, or worktree status exits nonzero; otherwise `readable`. Append the ` locked` suffix to `missing`/`prunable` when the entry is locked.
   - Classify untracked files from `git status --porcelain=v1 --untracked-files=all` lines beginning `?? `. An untracked file is an exempt report artifact only when its repo-relative path matches `^docs/reports/[^/]+\.report\.json$`. Tracked status lines (` M`, `M `, `A `, `D `, etc.) are never exempt.
   - Inspect global link targets `resolveTargetDir(target, { homeDir, project: false, projectRoot: options.cwd })`, canonicalized; build shipped ID set with `getShippedSkills(mainCheckout)`. Inspect only entries whose name is in the shipped ID set and whose `lstat` type is `SymbolicLink`; ignore non-symlink entries even when their names match shipped IDs. Read `readlink`; resolve relative link values against the link directory, canonicalize existing ancestors, and append missing segments. Fail only when a shipped-ID symlink's canonical target is inside a linked worktree canonical path, or inside the canonical expected root and not inside the canonical main checkout. Ignore symlinks pointing to the canonical main checkout or `<main>/skills`, symlinks outside the expected root and outside linked worktrees, and non-shipped names.
   - Determine lines exactly as listed in Data and interface shapes, sorted lexically by canonical path for worktrees and by target name then entry name for links. Streams follow the pinned stream table.
   - Read-only guarantee: never call `worktree add/remove/prune/unlock`, `checkout`, `switch`, `fetch`, `remote set-head`, `link`, `fs.writeFile`, `fs.makeDirectory`, `fs.remove`, or similar mutating operations. `git status` always receives `--no-optional-locks`.
   - Use typed failures internally only where needed; expected git exit codes and missing/malformed inputs become report events, not thrown stack traces. Follow Effect guardrails: no raw try/catch, throw, Promise wrappers, Node fs/child_process imports, sync Schema decoding, console, or `as` assertions.

2. **`src/core/worktree-command.ts`** (new module)
   - Define `WorktreeCommandOptions<R = never> { args: readonly string[]; cwd: string; homeDir: string; run: CommandRunner<R> }`.
   - Export `parseWorktreeArgs(args: readonly string[]): { ok: true; value: { check: true; targets: TargetName[] } } | { ok: false; message: string }`.
   - Export `runWorktreeCommand<R = never>(options: WorktreeCommandOptions<R>): Effect.Effect<WorktreeCommandResult, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path | R>` and `WorktreeCommandResult { events: WorktreeEvent[]; exitCode: number; stderr: string[]; stdout: string[] }`.
   - Argument rules: `--check` required (repeated `--check` allowed); `--target <name>` and `--target=<name>` repeatable and comma-separated; default targets `claude` and `agents`; deduplicate targets preserving first-seen order; unknown target message lists `claude, agents, opencode, copilot, cursor, gemini, codex-legacy`; missing value `--target requires a value`; any other arg `Unknown option "<arg>"`; missing check `worktree requires --check`.
   - Usage errors return `events` with two stderr lines (`error: <message>`, `remediation: pnpm dev worktree --check [--target <name>]...`), `stdout: []`, `exitCode: 1`, and never fail through `runCli`.
   - For parsed args, call `auditWorktrees` with `targets` and `run`; convert its events to `stdout`/`stderr`, preserve `exitCode`, and compute `stdout`/`stderr` arrays by filtering event streams.

3. **`src/cli.ts`**
   - Import `nodeCommandRunner` from `./core/tracker/command-runner` and `runWorktreeCommand` from `./core/worktree-command`.
   - Add `worktree --check [--target <name>]...` to help under commands with a one-line read-only description.
   - Add dispatch after `link`:
     ```ts
     if (command === "worktree") {
       const result = yield* runWorktreeCommand({
         args,
         cwd: process.cwd(),
         homeDir: homedir(),
         run: nodeCommandRunner,
       });
       for (const event of result.events) {
         if (event.stream === "stdout") yield* Console.log(event.line);
         else yield* Console.error(event.line);
       }
       return result.exitCode;
     }
     ```
   - Do not change `runCli`, `link`, or existing command behavior.

4. **`src/core/worktree.test.ts`** (new tests) and **`src/core/worktree-command.test.ts`** (new tests)
   - Use `@effect/vitest`, temporary directories, `NodeServices.layer`, and `nodeCommandRunner` for real git fixtures. Use `node:child_process` helpers only in test files for fixture setup, real git commands, and the CLI dispatch test.
   - Add a helper to initialize a temp repo with `git init`, user config, commit signing disabled locally (`commit.gpgsign false` and fixture commits using `git -c commit.gpgsign=false commit`), initial commit, `origin` remote and `refs/remotes/origin/HEAD` where needed. For link tests create shipped skill dirs with minimal `SKILL.md` frontmatter, link targets with `symlinkSync`, and use `runLinkCommand` with `{ args, homeDir, projectRoot: repo, repoRoot: repo }` for remediation integration.
   - Keep fake-runner tests typed as `CommandRunner` returning `Effect.succeed({ exitCode, stderr, stdout })`.

5. **Docs and copy tests**
   - `README.md`: add `pnpm dev worktree --check` to Local development code block and commands block; add one paragraph explaining the default `.worktrees/` root, `Worktree root:` override, read-only check categories, failure/info policy, and that it is not run by `pnpm check` or CI.
   - `docs/PLAN.md`: add `pnpm dev worktree --check [--target <name>]...` to CLI block and a bullet describing the audit rules, output ordering, exit codes, read-only guarantee, and no CI run.
   - `AGENTS.md`: add `pnpm dev worktree --check` to Commands block after `pnpm dev link`.
   - `site/src/pages/reference.ts`: add command row `pnpm dev worktree --check [--target <name>]...` with a read-only audit description before `pnpm dev build`.
   - `site/src/pages/getting-started.ts`: add `pnpm dev worktree --check` to Link and check code block and one sentence on its read-only worktree audit and root rule.
   - `src/core/readme.test.ts`: extend local-development or command assertions for `pnpm dev worktree --check`, `.worktrees/`, `Worktree root:`, and read-only audit wording.
   - `src/core/docs-site.test.ts`: extend getting-started and reference assertions for `pnpm dev worktree --check`, `.worktrees/`, `Worktree root:`, read-only audit wording, and the new reference command row.

## Data and interface shapes

**Inputs**

```ts
type TargetName = "claude" | "agents" | "opencode" | "copilot" | "cursor" | "gemini" | "codex-legacy";
interface ParsedWorktreeArgs { check: true; targets: TargetName[] }
type ParseWorktreeArgsResult =
  | { ok: true; value: ParsedWorktreeArgs }
  | { ok: false; message: string };
```

**Structured result**

```ts
interface WorktreeEvent { line: string; stream: "stdout" | "stderr" }
interface WorktreeAuditResult { events: WorktreeEvent[]; exitCode: number }
interface WorktreeCommandResult {
  events: WorktreeEvent[];
  exitCode: number;
  stderr: string[];
  stdout: string[];
}
```

**Streams**

- **stdout:** all `info` lines; audit `fail` lines for default branch unknown, main checkout branch/dirt, worktree root validation/ignore/not-directory, worktree outside/missing/prunable, worktree read states, link target absent/ok/count, and links pointing into worktrees. Each audit `remediation:` line uses its failure line's stream.
- **stderr:** usage errors (`error:` and usage `remediation:`), `fail repository: not inside a git worktree`, generic `fail git ...`, unreadable worktree, unreadable link target, and unreadable worktree root/AGENTS read failures. Each stderr remediation uses stderr.
- Report `info` and audit `fail` lines go to stdout; read and git failures go to stderr.

**Git command exit codes and precedence**

| Command/action | Exit 0 | Exit 1 | Other nonzero or spawn error | After result |
| --- | --- | --- | --- | --- |
| `git rev-parse --is-inside-work-tree` | stdout `true` continues; any other stdout is repository failure | repository failure | repository failure | Stop on failure; non-git prints only `fail repository: not inside a git worktree` and its remediation on stderr |
| `git worktree list --porcelain` | Parse entries | Generic git failure | Generic git failure | Stop on failure; no later sections |
| `git symbolic-ref --short refs/remotes/origin/HEAD` | Output `origin/<branch>` sets default branch; malformed/empty output is default-branch unknown | Default-branch unknown | Default-branch unknown | Continue; branch comparison skipped when unknown |
| `git branch --show-current` | Output branch or empty for detached | Generic git failure | Generic git failure | Continue; skip main branch line on failure |
| `git --no-optional-locks status --porcelain=v1 --untracked-files=all` (main) | Classify tracked, unrelated untracked, report artifacts | Generic git failure | Generic git failure | Continue; skip main clean/dirt/report lines on failure |
| `git check-ignore -q -- <root>/` | Root ignored passes | Root not ignored failure (stdout) | Generic git failure (stderr) | Continue; no root pass/fail line on generic failure |
| `git --no-optional-locks status --porcelain=v1 --untracked-files=all` (worktree) | Classify clean/dirty | Worktree unreadable failure (stderr) | Worktree unreadable failure (stderr) | Continue with other worktrees; no info line for unreadable worktree |
| `git merge-base --is-ancestor <head> <ref>` | Merged true for that ref | Not merged for that ref | Generic git failure (stderr) | Continue; merged flag only when exit 0 for local or remote default |
| Filesystem read (`lstat`, `readDirectoryEntries`, `readFileString`) | Use result | `NotFound` follows absent/missing rules; other errors use the owning unreadable failure row | Same as read error | Continue where section output is still possible |

**Exact output lines**

Paths are canonical absolute paths unless a line explicitly says relative. Sorted sets use JavaScript lexical comparison (`<`/`>` on strings). Streams are pinned above.

- Repository line: `info repository <canonical-main-checkout>` (stdout)
- Default branch:
  - pass: `info default-branch <branch>` (stdout)
  - fail: `fail default-branch: unknown` then `remediation: git -C <canonical-main-checkout> remote set-head origin -a` (stdout)
- Main checkout branch:
  - default branch known and current branch equals it: `info main-checkout branch <branch>` (stdout)
  - default branch known, current branch empty: `fail main-checkout: detached` then `remediation: git -C <canonical-main-checkout> switch <default>` (stdout)
  - default branch known, other branch: `fail main-checkout: branch <current>, expected <default>` then `remediation: git -C <canonical-main-checkout> switch <default>` (stdout)
  - default branch unknown: `info main-checkout branch <current-or-detached>` and no branch failure/remediation (stdout)
- Worktree root:
  - pass: `info worktree-root <canonical-root> ignored` (stdout)
  - invalid override: `fail worktree-root: <reason>` then `remediation: set one 'Worktree root: <repo-relative-path>' line in <canonical-main-checkout>/AGENTS.md` (stdout)
  - root path exists as file or symlink, or is otherwise not a directory: `fail worktree-root: <lexical-root> is not a directory` then `remediation: replace <lexical-root> with a directory or update the AGENTS.md Worktree root value` (stdout)
  - root not ignored: `fail worktree-root: <relative-root>/ is not ignored` then `remediation: append '/<relative-root>/' to <canonical-main-checkout>/.gitignore` (stdout)
  - root/AGENTS read error: `fail worktree-root: <path> unreadable` then `remediation: check permissions on <path>` (stderr)
- Main checkout dirt and report artifacts:
  - each exact untracked report artifact, sorted by relative path: `info report-artifact <repo-relative-path>` (stdout, no leading `./`)
  - clean: `info main-checkout clean` (stdout)
  - dirty: `fail main-checkout: <tracked> tracked change(s), <unrelated> unrelated untracked file(s)` then `remediation: review with git -C <canonical-main-checkout> status --short; move or commit changes before rerunning` (stdout)
  - `<tracked>` counts tracked status entries; `<unrelated>` counts untracked entries not matching the report artifact regex; exact report entries are not counted as dirt.
- Linked worktrees sorted by canonical path. For each worktree, apply precedence `missing` before `prunable` before `unreadable` before `readable`; the ` locked` suffix applies to `missing` and `prunable`:
  - outside root: `fail worktree <canonical-path>: outside <canonical-root>` then `remediation: inspect with git -C <canonical-main-checkout> worktree list; move the worktree under <canonical-root> after preserving its work` (stdout)
  - missing unlocked: `fail worktree <canonical-path>: missing` then `remediation: git -C <canonical-main-checkout> worktree prune` (stdout)
  - missing locked: `fail worktree <canonical-path>: missing (locked)` then `remediation: git -C <canonical-main-checkout> worktree unlock <canonical-path> && git -C <canonical-main-checkout> worktree prune` (stdout)
  - prunable unlocked: `fail worktree <canonical-path>: prunable` then `remediation: git -C <canonical-main-checkout> worktree prune` (stdout)
  - prunable locked: `fail worktree <canonical-path>: prunable (locked)` then `remediation: git -C <canonical-main-checkout> worktree unlock <canonical-path> && git -C <canonical-main-checkout> worktree prune` (stdout)
  - unreadable: `fail worktree <canonical-path>: unreadable` then `remediation: check permissions on <canonical-path>` (stderr)
  - readable: `info worktree <canonical-path> branch <branch-or-detached> <clean|dirty>` plus ` locked` if locked and ` merged` if merged; when locked with non-empty reason, immediately follow with `info worktree-lock <canonical-path> <reason>` (stdout). Clean/dirty check uses `--no-optional-locks status --porcelain=v1 --untracked-files=all` in that worktree and the same report-artifact exemption.
- Global link targets sorted by target name. Only shipped-ID symlink entries are inspected; non-symlink entries, non-shipped names, symlinks to the main checkout or `<main>/skills`, and unrelated symlinks outside the expected root and linked worktrees are ignored and never produce `fail link` lines. For each target:
  - read error: `fail link-target <target> <canonical-dir>: unreadable` then `remediation: check permissions on <canonical-dir>` (stderr)
  - absent: `info link-target <target> <canonical-dir> absent` (stdout)
  - readable no failures: `info link-target <target> <canonical-dir> ok` (stdout)
  - readable with failures: `info link-target <target> <canonical-dir> <n> worktree link(s)` then for each failing entry sorted by entry name: `fail link <target> <link-path>: points into worktree <owning-worktree-path> (target <resolved-target>)` then `remediation: cd <canonical-main-checkout> && pnpm dev link --force --target <target>` (stdout). `<link-path>` is the canonical symlink path `<canonical-dir>/<entry>`; `<resolved-target>` is the canonicalized symlink target path; `<owning-worktree-path>` is the canonical linked worktree path containing the target when one matches, else `<canonical-root>/<first-path-segment-below-root>`, else `<canonical-root>`.
- Generic git helper failure: `fail git <command-args-joined-by-space>: <message>` where `<command-args-joined-by-space>` is the logical command args without the internal `-C <main>` selector (check-ignore uses the repo-relative root), `<message>` is first non-empty stderr line trimmed, or `exit <code>` if none; then `remediation: verify git is installed and the checkout is readable` (stderr). Initial non-git check uses `fail repository: not inside a git worktree` then `remediation: run pnpm dev worktree --check from a git checkout` (stderr) and emits nothing else.
- Usage errors: stderr `error: <message>` then `remediation: pnpm dev worktree --check [--target <name>]...`; stdout empty; exit 1.
- Exit 0 only when no `fail` line and no stderr error line; otherwise exit 1. `info` lines alone do not fail.
- Order of stdout sections: repository, default branch, main checkout branch, worktree root, main checkout report artifacts and clean/dirt, worktrees sorted by canonical path, link targets sorted by target name. stderr failures appear in the order their section runs. No blank lines or extra headers.

## Test cases

1. **Clean repo passes with exact output.** Temp git repo on `main`, `origin/HEAD -> origin/main`, `.gitignore` contains `/.worktrees/`, clean status, no linked worktrees, fake empty home. Assert exit 0 and exact stdout:
   ```text
   info repository <real repo>
   info default-branch main
   info main-checkout branch main
   info worktree-root <real repo>/.worktrees ignored
   info main-checkout clean
   info link-target agents <home>/.agents/skills absent
   info link-target claude <home>/.claude/skills absent
   ```
   Fails before implementation because `worktree` command and core module do not exist.
2. **Wrong main branch and detached HEAD fail.** On branch `feature/work`, assert stdout has `fail main-checkout: branch feature/work, expected main` and `remediation: git -C <repo> switch main`; detached HEAD asserts `fail main-checkout: detached` with the same switch remediation; both exit 1, stderr empty.
3. **Missing remote HEAD fails only default check.** Repo with no `refs/remotes/origin/HEAD` asserts stdout `fail default-branch: unknown`, `remediation: git -C <repo> remote set-head origin -a`, `info main-checkout branch main`, and no wrong-branch failure; exit 1, stderr empty.
4. **Report artifact exemption and dirt classification.** Untracked direct `docs/reports/alpha.report.json` yields stdout `info report-artifact docs/reports/alpha.report.json`, `info main-checkout clean`, exit 0. Tracked modification to `docs/reports/alpha.report.json` yields `fail main-checkout: 1 tracked change(s), 0 unrelated untracked file(s)`, exit 1. Untracked `notes.txt` and `docs/reports/nested/beta.report.json` yield `fail main-checkout: 0 tracked change(s), 2 unrelated untracked file(s)` and no report-artifact line for the nested path, exit 1. Assert order has worktree-root line before report-artifact/main-checkout dirt lines.
5. **Worktree root rules and override parsing.** Default without ignore fails with relative `.worktrees/` remediation; with `/.worktrees/` ignored passes. `Worktree root: custom/wts` plus ignored `custom/wts/` passes with canonical root in output. ``Worktree root: `custom/wts` `` wrapped in matching backticks plus ignored `custom/wts/` also passes and strips exactly one pair of backticks. Duplicate lines, empty value, absolute path, and `../escape` each fail with pinned reasons `duplicate Worktree root line`, `empty Worktree root value`, `absolute Worktree root path`, `Worktree root escapes repository` and exact remediation. Root existing as a file fails with `is not a directory`; a symlink `.worktrees` that points to a real directory also fails with `is not a directory`, proving lstat check happens before realPath.
6. **Linked worktree state reporting.** Create linked worktrees under `.worktrees/feat-a` and `.worktrees/feat-b`. Give feat-a one commit ahead of main; assert stdout `info worktree <canonical-path> branch feat-a clean` with no ` merged`. Modify a file in feat-b -> line ends `dirty` and exit 0. Add a report-only untracked file in a worktree -> state stays `clean`. Create a merged branch at main HEAD (or merged into main) -> line includes ` merged` and exit 0. Lock a worktree with `git worktree lock --reason "busy"` -> line ends ` locked`, followed by `info worktree-lock <canonical-path> busy`. Detached worktree -> `branch detached`.
7. **Outside, missing, and locked-missing worktrees.** Worktree created outside root -> stdout `fail worktree <path>: outside <root>` and advisory remediation, exit 1. Remove a clean unlocked worktree directory while leaving git metadata -> exactly `fail worktree <path>: missing` (never `prunable` when lstat is NotFound) with prune remediation; test executes the printed prune command via git in the temp repo to verify it clears the entry. Lock a worktree then remove its directory -> exactly `fail worktree <path>: missing (locked)` with `worktree unlock <path> && ... worktree prune`; executing the printed command sequence clears the fixture. For `prunable` with an existing path, use a fake `CommandRunner` returning an existing worktree path plus a `prunable` porcelain marker and assert exact `prunable` (unlocked) and `prunable (locked)` lines and remediations.
8. **Invocation from subdirectory, linked worktree, and symlinked path.** Run from a subdirectory of main and from inside a linked worktree; assert repository line is canonical main checkout, main branch is checked from main, and linked worktree is listed. Create repo under a symlink to a real directory and run from the symlink path; assert canonical real path in output and containment still passes.
9. **Link target failures, scoping, and streams.** Create shipped skill `skills/meta/alpha/SKILL.md`; symlink fake home `.claude/skills/alpha` into a linked worktree path -> stdout includes `info link-target claude <canonical-dir> 1 worktree link(s)`, `fail link claude <link-path>: points into worktree <owning-path> (target <resolved-target>)`, `remediation: cd <repo> && pnpm dev link --force --target claude`; exit 1. Non-shipped symlink `extra` pointing into a worktree is ignored (`ok`, exit 0). A non-symlink entry named `alpha` (directory or file) is ignored (`ok`, exit 0). A shipped-ID symlink `alpha` pointing at `<repo>/skills/meta/alpha` (main checkout) is ignored (`ok`, exit 0). A shipped-ID symlink pointing outside the repo and expected root is ignored (`ok`, exit 0). Dangling shipped-ID symlink into `.worktrees/gone/skills/meta/alpha` outputs owning path `<canonical-root>/gone` and full target path. `--target opencode` failure prints `--target opencode` in remediation and counts `opencode`. Unreadable target directory (`chmod 000` restored in cleanup, or equivalent failure fixture) yields stderr `fail link-target <target> <canonical-dir>: unreadable` plus stderr remediation, exit 1. Absent target prints stdout `absent`.
10. **Remediation integration clears failures.** Temp repo with linked worktree and shipped skill `alpha`, fake home target dirs for `claude` and `opencode`; create shipped-ID symlinks into the worktree, run audit -> exit 1 for each target. Execute `runLinkCommand({ args: ["--force", "--target", target], homeDir, projectRoot: repo, repoRoot: repo })`, rerun audit -> link failure gone and link points at `<repo>/skills/meta/alpha`; repeat for default target `claude` and non-default target `opencode`. Non-shipped entries remain untouched.
11. **Non-git and read-only guarantees.** Non-git temp dir yields only stderr repository failure and remediation, stdout empty, exit 1. Snapshot repo files, `.git` contents, worktree `git worktree list --porcelain`, and fake home links before and after clean and failing audits; assert identical snapshots. Fake `CommandRunner` asserts `git status` always receives `--no-optional-locks`.
12. **Usage errors, CLI dispatch, and no stack trace.** `parseWorktreeArgs` cases: `[]` -> `worktree requires --check`; `["--check"]` -> default targets; `["--check","--target","opencode,claude"]` and `["--check","--target=agents"]` parse; `["--target","claude"]` -> missing check; `["--check","--bogus"]` -> `Unknown option "--bogus"`; `["--check","--target"]` -> `--target requires a value`; unknown target lists all known names; duplicate targets dedupe preserving first order. `runWorktreeCommand` usage result has stderr `error: ...` and remediation, empty stdout, exit 1, no `Cause`/stack text. Add CLI dispatch test using `spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", "worktree", "--bogus"], { cwd: process.cwd(), encoding: "utf8" })`; assert status 1, stdout empty, and stderr trimmed equals the two expected `error:`/`remediation:` lines with no stack.
13. **Git exit-code and unreadable rows.** Use a fake `CommandRunner` on a temp repo to pin:
    - `branch --show-current` exit 2, stderr `boom` -> stderr `fail git branch --show-current: boom` plus remediation; audit continues other sections; exit 1.
    - `check-ignore` exit 2, stderr `ignore failed` -> stderr `fail git check-ignore -q -- .worktrees/: ignore failed` plus advisory remediation; no root pass/fail info line; continues; exit 1.
    - `merge-base` exit 128 -> stderr `fail git merge-base --is-ancestor <head> <ref>: <message>` plus remediation; continues; exit 1.
    - Worktree status exit 128 -> stderr `fail worktree <path>: unreadable` plus `remediation: check permissions on <path>`; no info line for that worktree; continues; exit 1. Also cover a worktree path replaced by a regular file and a root/AGENTS read error with stderr unreadable rendering.

## Verification commands

```bash
pnpm vitest run src/core/worktree.test.ts src/core/worktree-command.test.ts src/core/readme.test.ts src/core/docs-site.test.ts
pnpm dev worktree --bogus
pnpm dev worktree --check
pnpm check
```

Expected outcomes:

- Targeted vitest suite passes all new and updated tests.
- `pnpm dev worktree --bogus` exits 1 with two stderr lines (`error: ...`, `remediation: ...`), stdout empty, and no stack trace.
- `pnpm dev worktree --check` in this repo exits 1 on current drift: main checkout branch `discovery/automatic-worktrees` is not default `main`, `.worktrees/` is missing from `.gitignore`, six linked worktrees are outside the expected root, and main checkout has tracked dirt plus unrelated untracked docs while exact `docs/reports/*.report.json` files are listed as report artifacts. It prints expected sections/remediations and leaves `git status --porcelain` and `git worktree list --porcelain` unchanged.
- `pnpm check` exits 0 with lint, typecheck, site typecheck, docs build, tests, build, validate, catalog check, and generated freshness passing.

## Docs and generated updates

- Update `README.md`, `docs/PLAN.md`, `AGENTS.md`, `site/src/pages/reference.ts`, `site/src/pages/getting-started.ts`, `src/core/readme.test.ts`, and `src/core/docs-site.test.ts`.
- `GLOSSARY.md` already includes `Worktree root` and `Worktree audit check`; do not rewrite those entries.
- No skill frontmatter changes, generated catalog changes, site generated JSON changes, or skill script bundles are expected. If `pnpm dev catalog --check` reports drift, only regenerate with `pnpm dev catalog --write` when the diff is solely from intended docs copy; do not add catalog entries.

## Rollback and stop points

- Rollback: remove the new `worktree` CLI dispatch and help block, delete `src/core/worktree.ts`, `src/core/worktree-command.ts`, and their tests, remove added docs/tests assertions, and restore omitted rows. No persisted data, migrations, external state, or generated bundles are affected.
- Stop and return to `write-plan` if implementation requires mutating git/worktree state, JSON output, project-scope link scanning, nonliteral AGENTS parsing, a new dependency, or a behavior not specified here.
- Stop and return to planning if a test shows `link --force --target` does not clear a shipped worktree link while leaving non-shipped entries untouched, or if `git status --no-optional-locks` cannot guarantee read-only behavior.

## Open gaps

None.
