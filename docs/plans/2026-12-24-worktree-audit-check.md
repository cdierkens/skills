---
title: Read-only worktree audit check
status: active
date: 2026-12-24
---

# Read-only worktree audit check

## Ticket

GitHub issue #57: https://github.com/cdierkens/skills/issues/57

Problem: worktree use is optional and nothing checks whether the main checkout stays on the default branch, whether project-local worktrees use a standard ignored root, whether leftover, stale, dirty, or merged worktrees exist, whether global skill links point into a worktree, or whether report files are being mistaken for unrelated dirt. The main checkout was on `release/55` on 2026-12-24 with six leftover worktrees, and the repo has no worktree diagnostic.

Intended outcome: add a deterministic read-only local check, `pnpm dev worktree --check`, that reports repo, main-checkout, worktree-root, worktree, report-file, and global skill-link state with exact remediation commands and exit codes. The first slice never mutates anything; repair actions and the worktree lifecycle, environment setup, and versioning changes are fast follows on the ticket.

Done criteria:

- `pnpm dev worktree --check` exists in the root CLI, help, README, docs/PLAN, AGENTS commands, and docs-site reference and getting-started copy.
- The check resolves the default branch, audits the main checkout, resolves and verifies the worktree root and its ignore rule, enumerates and classifies registered worktrees, separates exact report artifacts from unrelated dirt, and warns when global skill links point into a worktree.
- Exit codes and output are deterministic, and the command changes no files, git state, links, or worktree metadata.
- Tests cover clean and failing cases, and `pnpm check` passes.

## Scope and non-goals

In scope:

- Add `worktree --check` to `src/cli.ts` and the top-level help text.
- Add the read-only audit core and command renderer under `src/core/` with Effect services and typed errors.
- Resolve the default branch from `refs/remotes/origin/HEAD`, with no hard-coded `main` fallback.
- Resolve the expected worktree root from the default `<repo>/.worktrees/` or a literal `Worktree root: <relative-path>` line in `AGENTS.md`.
- Check the main checkout branch and dirt, excluding only untracked direct files matching `docs/reports/*.report.json`.
- Verify the project-local worktree root with `git check-ignore`.
- Audit registered linked worktrees for path containment, missing paths, readability, dirty state, lock state, branch or detached HEAD, and already-merged state.
- Check global link targets `claude` and `agents` by default, with repeatable or comma-separated `--target <name>` using the same global target names as `link`.
- Print deterministic lines and exact remediation commands, exiting 0 for clean or informational-only output and 1 for any failure.
- Update README, `docs/PLAN.md`, `AGENTS.md` commands, `site/src/pages/reference.ts`, `site/src/pages/getting-started.ts`, and their tests.
- Record `Worktree root` and `Worktree audit check` terms in `GLOSSARY.md`; both were written during the 2026-12-24 planning round.

Non-goals:

- Repair or apply actions, worktree creation, removal, pruning, unlocking, branch deletion, ignore edits, link relinking, or tracker writes beyond the ticket stage record.
- JSON or machine-readable output.
- A CLI `--worktree-root` option or free-form parsing of AGENTS prose.
- Fetching remotes or updating refs.
- Squash-merge detection beyond local ancestor checks, or any remote GitHub API lookup.
- Scanning project-scoped skill links in the target repository.
- Changing `implement-ticket`, `release-change`, `production-follow-up`, or `setup-repo` lifecycle behavior. Those remain fast follows from ticket #57.
- Skill version stamping and bump checks.

## Behavior and systems model

Actors: a developer or agent runs `pnpm dev worktree --check [--target <name>]...` from any directory inside a git checkout, including a subdirectory or a linked worktree. The command reads git metadata, worktree files, `AGENTS.md`, `.gitignore`, and global skill link directories only.

Invocation context and canonical paths:

1. Confirm the current directory is inside a git worktree with `git rev-parse --is-inside-work-tree`. A non-git directory exits 1 with a failure line and a remediation line, not a stack trace.
2. Read `git worktree list --porcelain` once from the invocation directory. The first `worktree` entry is the main checkout and defines `<repo>` for this check. Run every main-checkout command with `-C <repo>` so running the check from a linked worktree or subdirectory still audits the main checkout, main checkout branch, main checkout status, main `AGENTS.md`, and main `.gitignore`.
3. Canonicalize existing paths (main checkout, existing linked worktrees, existing target directories, existing root) with filesystem real-path resolution. Resolve missing paths lexically against the canonical main checkout or the nearest existing ancestor, so symlinked temp paths such as macOS `/var/...` versus `/private/var/...` do not break containment. Resolve symlink targets relative to the link directory, canonicalize the longest existing ancestor, and append the remaining segments lexically. Use normalized path containment with path separators, never string-prefix matching.

Inputs and arguments:

- `--check` is required. `pnpm dev worktree` without it, or any unsupported flag such as `--json`, `--apply`, `--force`, `--project`, or `--all-targets`, fails with a usage error on stderr and exit 1.
- `--target <name>` and `--target=<name>` accept `claude`, `agents`, `opencode`, `copilot`, `cursor`, `gemini`, and `codex-legacy`, repeatable or comma-separated, defaulting to `claude` and `agents`. Unknown target names fail with the known list.
- No network access, no fetch, and no remote API calls.

Default branch:

1. Resolve the default branch from `git -C <repo> symbolic-ref --short refs/remotes/origin/HEAD`. Strip the `origin/` prefix to get the branch name. If the ref is missing, unreadable, or does not resolve under `refs/remotes/origin/`, record a failure line and print the remediation command `git -C <repo> remote set-head origin -a`. Do not guess `main` or `master`.

Main checkout:

1. Read the main checkout branch with `git -C <repo> branch --show-current`. A detached HEAD or any branch other than the default branch is a failure with the exact switch command as remediation.
2. Read main checkout status with a read-only git invocation (`git -C <repo> --no-optional-locks status --porcelain=v1 --untracked-files=all`) so the index is not refreshed or written. Tracked changes of any kind, including tracked report files, are failures. Untracked files are failures except direct untracked files matching `docs/reports/*.report.json`; those are printed as informational `report-artifact` lines and counted separately from unrelated untracked files.
3. The main checkout path is reported explicitly and never treated as a linked worktree or a worktree-link target.

Worktree root:

1. Default root is `<repo>/.worktrees`, normalized to an absolute path inside the canonical main checkout.
2. If `<repo>/AGENTS.md` exists, read literal lines whose trimmed text starts with `Worktree root:`. The value after the colon is trimmed; surrounding backticks are not required. More than one matching line, an empty value, an absolute path, or a path that resolves outside the canonical main checkout is a failure. No other prose is parsed.
3. Run `git -C <repo> check-ignore -q -- <relative-root>/` against the declared root. Exit 0 passes and reports the root as ignored. Exit 1 is a failure with manual remediation to append `/<relative-root>/` to `<repo>/.gitignore`. Any other exit code is a read-error failure. Because overrides must resolve inside the repo, the ignore check always applies in this slice.
4. If the declared root exists as a file or symlink instead of a directory, fail with a clear root failure and manual remediation.

Registered worktrees:

1. Use the same `git worktree list --porcelain` output. The first entry is the main checkout; remaining entries are linked worktrees. Parse each entry's path, HEAD, branch or detached state, locked marker, and prunable marker.
2. Sort linked worktrees by canonical path before reporting. For each linked worktree:
   - A path outside the expected root is a failure with advisory remediation to inspect with `git -C <repo> worktree list` and move the worktree under the standard root after preserving its work.
   - A missing path or prunable entry is a failure. If unlocked, exact remediation is `git -C <repo> worktree prune`; if locked, exact remediation is `git -C <repo> worktree unlock <path> && git -C <repo> worktree prune`, printed only and never run. An unreadable path is a failure with advisory permission remediation.
   - A locked existing worktree is informational, with its lock reason when present.
   - A dirty worktree is informational and uses the same exact report-artifact exemption as the main checkout. A clean worktree is informational and clean.
   - A branch checked out in the worktree or a detached HEAD is informational. A branch whose worktree HEAD is an ancestor of the local default branch or `refs/remotes/origin/<default>` is additionally informational as `merged`; squash merges and rebased equivalents are not detected in this slice. Merged state never causes a failure.
   - A worktree that is both dirty and merged reports both informational states without failing.

Global skill links:

1. For each selected target, resolve the global target directory with the existing link target path rule (`resolveTargetDir` with `project: false`), then canonicalize it.
2. If the target directory does not exist, print an informational line that it is absent and do not fail. If it cannot be read, fail with advisory permission remediation.
3. Build the shipped skill ID set from `<repo>/skills` with the existing `getShippedSkills` discovery. Inspect only directory entries whose names are in that set, with `lstat`, and resolve symlink targets with `readlink`. A shipped-ID symlink whose canonical target is inside any linked worktree path, or under the canonical expected root and not the main checkout, is a failure, including a dangling link whose target path resolves under that root. Print the link path, target path, owning worktree path, and exact remediation `cd <repo> && pnpm dev link --force --target <target>` for that failing target. `--force` is required because a worktree target sits outside `<repo>/skills`, which `link` otherwise reports as a collision. A failure on `opencode` prints `--target opencode`, and default `claude` or `agents` failures print that target name too.
4. Symlinks to the main checkout, non-symlink entries, entries whose names are not shipped skill IDs, unrelated symlinks outside the repo, and stale shipped-ID links outside worktree paths are not this check's concern. Existing `link --check` owns link freshness, and `link` only manages entries matching shipped skill IDs.

Remediation contract:

| Failure class | Failure line | Remediation |
| --- | --- | --- |
| Not inside a git worktree | `fail repository: not inside a git worktree` | `remediation: run pnpm dev worktree --check from a git checkout` (advisory) |
| Git read or spawn error | `fail git <command>: <message>` | `remediation: verify git is installed and the checkout is readable` (advisory) |
| Default branch unresolved | `fail default-branch: unknown` | `remediation: git -C <repo> remote set-head origin -a` (exact) |
| Main checkout detached or wrong branch | `fail main-checkout: detached` or `fail main-checkout: branch <name>, expected <default>` | `remediation: git -C <repo> switch <default>` (exact) |
| Main checkout dirt | `fail main-checkout: <n> tracked change(s), <n> unrelated untracked file(s)` | `remediation: review with git -C <repo> status --short; move or commit changes before rerunning` (advisory) |
| Invalid or duplicate AGENTS override | `fail worktree-root: <reason>` | `remediation: set one 'Worktree root: <repo-relative-path>' line in <repo>/AGENTS.md` (manual) |
| Root exists as non-directory | `fail worktree-root: <path> is not a directory` | `remediation: replace <path> with a directory or update the AGENTS.md Worktree root value` (manual) |
| Root not ignored | `fail worktree-root: <relative>/ is not ignored` | `remediation: append '/<relative>/' to <repo>/.gitignore` (manual) |
| Worktree outside root | `fail worktree <path>: outside <root>` | `remediation: inspect with git -C <repo> worktree list; move the worktree under <root> after preserving its work` (advisory) |
| Worktree missing or prunable, unlocked | `fail worktree <path>: missing` or `fail worktree <path>: prunable` | `remediation: git -C <repo> worktree prune` (exact) |
| Worktree missing or prunable, locked | `fail worktree <path>: missing (locked)` or `fail worktree <path>: prunable (locked)` | `remediation: git -C <repo> worktree unlock <path> && git -C <repo> worktree prune` (exact) |
| Worktree unreadable | `fail worktree <path>: unreadable` | `remediation: check permissions on <path>` (advisory) |
| Link target unreadable | `fail link-target <target> <dir>: unreadable` | `remediation: check permissions on <dir>` (advisory) |
| Global link points into worktree | `fail link <target> <entry>: points into worktree <path>` | `remediation: cd <repo> && pnpm dev link --force --target <target>` (exact) |
| CLI usage error | `error: <message>` on stderr | `remediation: pnpm dev worktree --check [--target <name>]...` (exact) |

Output and exit behavior:

- All normal report lines go to stdout in a stable order: repository, default branch, main checkout, worktree root and ignore state, report-artifact lines and unrelated-dirt count, linked worktrees sorted by canonical path, then link targets sorted by target name. Read errors and CLI usage errors go to stderr.
- Failure lines use the stable `fail` prefix, informational lines use `info`, and remediation lines use `remediation:`. Exact strings are pinned in tests and docs.
- Exit 0 only when there are no failure lines. Exit 1 for any failure, usage error, non-git directory, unreadable input, missing default branch, off-default main branch, main-checkout dirt, non-ignored or invalid root, nonstandard or missing worktree, or global link pointing into a worktree. Informational lines alone still exit 0.
- `runWorktreeCommand` renders expected usage errors, git exit failures, and read failures into command events with exit 1 instead of failing through `Effect.fail(CliError)` to `runCli`. The existing `runCli` boundary prints `Cause.pretty`, so this command must not leak a stack trace for expected failures. Tests cover invalid flags and stderr shape. `runCli` itself is not changed.
- The command is strictly read-only: no files, directories, symlinks, index entries, refs, locks, worktree metadata, or tracker state change.

## Approach and tradeoffs

Chosen approach: add a dedicated read-only root CLI command, backed by a small Effect core with injected git command runner and filesystem/read-only probes, mirroring the existing `link --check` architecture and output discipline. Resolve the main checkout from the first `git worktree list --porcelain` entry and canonicalize paths so the command audits the main checkout from any subdirectory or linked worktree, including macOS symlinked temp paths. Reuse `targetNames`, `defaultTargetNames`, and `resolveTargetDir` from `src/core/link.ts`, `CommandRunner` from `src/core/tracker/types.ts` and `nodeCommandRunner` from `src/core/tracker/command-runner.ts`, `CliError`, and the `runCli` boundary. Render expected usage and git failures as command events with exit 1 instead of throwing through `runCli`, which prints `Cause.pretty`. Add focused command-module tests using temporary git repos and a fake home directory. Update user-facing command docs and site copy with matching tests.

Why it fits:

- It delivers the smallest independently valuable slice from discovery: immediate visibility into current drift and unsafe state without destructive cleanup code.
- It makes the standard root, default-branch resolution, ignore rule, report-file exemption, and link hazard concrete and testable before those rules are embedded into lifecycle skills.
- Read-only behavior is enforceable and reversible; repair can be added after the audit contract and tests are trusted.

Tradeoffs:

- Separate command instead of extending `pnpm dev link --check`: keeps link freshness focused and lets worktree rules evolve with lifecycle work. Slight duplication in target option parsing is accepted unless a small shared parser falls out naturally.
- Text only instead of JSON: matches existing diagnostics and keeps the first slice small. Automation can parse stable lines later if needed.
- Strict `origin/HEAD` instead of branch fallback: avoids wrong advice in repos whose default is `staging` or another name, at the cost of requiring `git remote set-head origin -a` when the remote HEAD is unset.
- Info-only dirty, locked, and merged worktrees: prevents the check from failing during normal in-progress work while still showing cleanup candidates. Cleanup safety rules remain for the fast-follow lifecycle ticket.
- Ancestor-only merged detection: simple and offline, but does not recognize squash merges until a later slice.
- Main-checkout commands all run with `-C <repo>` and path comparisons use canonical filesystem paths, which costs a few real-path probes but avoids auditing the wrong checkout or misclassifying paths under symlinked temp directories.
- Expected command failures render as events rather than `CliError` thrown to `runCli`; `link` behavior stays untouched while this command meets the no-stack-trace contract.

## Decisions

- Command is `pnpm dev worktree --check`, read-only, deterministic text output, exit 0 for clean or info-only and 1 for drift or errors. Human confirmed 2026-12-24.
- Default root is `<repo>/.worktrees/`. A literal `Worktree root: <relative-path>` line in `AGENTS.md` is the only override; invalid, duplicate, absolute, or escaping paths fail. Human confirmed the override rule on 2026-12-24; rejecting invalid values is a routine validation consequence.
- Failure conditions: off-default main checkout branch, tracked dirt or unrelated untracked files in the main checkout, project-local root not ignored, worktree outside expected root, missing or unreadable worktree, and global skill links pointing into a worktree. Informational conditions: clean, dirty, locked, and merged worktree state; exact untracked report files. Human confirmed 2026-12-24.
- Default branch resolves from `refs/remotes/origin/HEAD`; missing or unreadable fails with remediation `git remote set-head origin -a`. Human confirmed 2026-12-24.
- Link scope defaults to global `claude` and `agents`, with `--target <name>` repeatable or comma-separated for other global targets. Project-scoped links are out of scope. Human confirmed 2026-12-24.
- `--check` is required and mutation, JSON, project, all-targets, and force flags are rejected in this slice. Agent decision from the ticket scope.
- Main checkout is the first `git worktree list --porcelain` entry and every main-checkout command runs with `-C <repo>`, so invocation from a subdirectory or linked worktree audits the main checkout. Agent decision from correctness and the plan check.
- Existing paths use filesystem canonicalization and missing paths resolve against the canonical main checkout or nearest existing ancestor, avoiding macOS `/var` versus `/private/var` containment errors. Agent decision.
- Expected usage errors, git exit failures, and read failures render as command events with exit 1; `runCli` and existing `link` behavior are unchanged. Agent decision to avoid stack traces in this command.
- Each failure class has a defined failure and remediation line in the remediation contract; exact commands are printed where safe, and manual or advisory cases are labeled as such. Agent decision from the ticket's exact-command requirement.
- Link failure detection covers only global target entries matching shipped skill IDs (`getShippedSkills`); non-shipped entries are ignored. Remediation prints `cd <repo> && pnpm dev link --force --target <target>` because `link` treats a worktree target outside `<repo>/skills` as a collision unless forced. Agent decision from the plan check.
- Exact untracked direct `docs/reports/*.report.json` files are informational report artifacts; tracked report changes remain failures. Agent decision matching `review-change` and `verify-change`.
- Merged is ancestor-only against the local or remote default branch and informational; squash merge detection is deferred. Agent decision.
- Glossary terms `Worktree root` and `Worktree audit check` are written in root `GLOSSARY.md` from the confirmed 2026-12-24 planning rules.

## Rejected alternatives

- **Extend `pnpm dev link --check` with worktree checks.** Rejected because link freshness and worktree policy are separate concerns with different targets, remediation, and future repair behavior.
- **Add repair or cleanup in the first slice.** Rejected because destructive removal, ignore edits, and branch deletion need their own safety design and tests; this slice proves the report contract first.
- **Parse free-form `AGENTS.md` prose or add `--worktree-root`.** Rejected to keep the first contract deterministic and small; a literal line plus default covers the repo convention.
- **Default to `main` when `origin/HEAD` is missing.** Rejected because repos with `staging` or renamed default branches would get false failures and bad remediation.
- **Fail on dirty, locked, or merged worktrees.** Rejected because active worktrees are normally dirty or locked, and merged detection is only informational in this slice.
- **Scan all harness and project-scoped link directories.** Rejected for first-slice scope; global defaults plus explicit `--target` cover the observed breakage from `pnpm dev link`.
- **Use `git status` without `--no-optional-locks`.** Rejected because read-only behavior should not refresh or write the index.

## Repo facts

- `package.json:13` defines `dev` as `tsx src/cli.ts`; all root commands go through `src/cli.ts:13-31` help and dispatch. `src/cli.ts:19-28` documents `link` and its options; `src/cli.ts:114-129` dispatches `link` through `runLinkCommand` and `runCli`.
- `src/core/link-command.ts:52` defines `parseLinkArgs`, `:103` defines `runLinkCommand`, and `:145`/`:192` render check and link reports into deterministic event lines and exit results. `parseLinkArgs` rejects invalid combinations with `CliError`. `src/core/link.ts:5-30` defines target names, default targets, and global target path segments; `src/core/link.ts:130` defines `checkLinks`; `src/core/link.ts:269` defines `linkSkills`; `src/core/link.ts:421` exports `resolveTargetDir`.
- `src/core/tracker/types.ts:17` defines `CommandRunner`; `src/core/tracker/command-runner.ts:8` defines `nodeCommandRunner`, which wraps `ChildProcess.make`. `src/core/errors.ts:17-19` defines `CliError`; `src/core/run-cli.ts:9-12` prints `Cause.pretty` on failures and sets the process exit code at the boundary.
- Existing tests use `@effect/vitest`, temporary directories, and `NodeServices.layer` (`src/core/link-check.test.ts`, `src/core/link-command.test.ts`). README and site command assertions live in `src/core/readme.test.ts:21-28,128-153` and `src/core/docs-site.test.ts:294-400,714-745,830-846`.
- Current docs to update: `README.md:39-52` local development and `README.md:127-145` commands; `docs/PLAN.md:160-179` CLI tracking; `AGENTS.md:22-36` commands; `site/src/pages/reference.ts:16-17` command table; `site/src/pages/getting-started.ts:75-83` link and check section.
- Exact report-file exemption exists in `skills/sdlc/review-change/SKILL.md:17` and `skills/sdlc/verify-change/SKILL.md:18`. Main-checkout drift observed on 2026-12-24 includes branch `release/55`, six leftover worktrees, and dozens of untracked reports plus one modified tracked report.
- `src/core/link.ts:22-30` stores global target paths; observed live `~/.claude/skills` and `~/.agents/skills` symlinks point into the main checkout, so a link target inside `.worktrees` is a concrete cleanup hazard.
- `GLOSSARY.md` currently has `Planning lens`; this planning round added `Worktree root` and `Worktree audit check`. ADR 0008 defers versioning and is unrelated to this slice.

## Planning lenses

- **Lenses:** API. Triggers: new root CLI command and `--target` option in `src/cli.ts`, its help text, `src/core/worktree-command.ts`, and `src/core/worktree.ts` with a documented output and exit contract.
- **Reused pieces:**
  - `src/core/link.ts` (`targetNames`, `defaultTargetNames`, `resolveTargetDir`): reuse the existing global target names and path resolution instead of duplicating target locations.
  - `src/core/discovery.ts` (`getShippedSkills`): reuse shipped skill IDs to scope global link entries to the same set `link` manages.
  - `src/core/link-command.ts` and `src/core/link-check.test.ts`: reuse the deterministic event/line renderer and read-only local diagnostic pattern, expecting exact stdout and exit codes.
  - `src/core/tracker/types.ts` (`CommandRunner`) and `src/core/tracker/command-runner.ts` (`nodeCommandRunner`): reuse typed child-process invocation for read-only git commands with an injectable runner in tests.
  - `src/core/errors.ts` (`CliError`) and `src/core/run-cli.ts`: reuse existing typed CLI failure types where internal, while rendering expected worktree-command failures as events before the boundary.
  - Filesystem `Path`/`FileSystem` services in the Effect core: reuse canonical path resolution and filesystem probes rather than adding a path helper dependency.
- **Missing shared pieces:** None. The new command's audit logic is ticket-specific and lives in a new core module; no shared contract, schema, or store is needed. UI lens: None, because only copy rows are added to existing docs pages with no new component, styling, or visual states. Data lens: None, because the command reads git metadata and files without schemas, migrations, stores, caches, or persistence.

## Slices

### Slice 1: Add the read-only worktree audit command and its docs

- **Value:** Chris can run one local command to see whether the main checkout is on the default branch, whether the standard worktree root is ignored, which worktrees are clean, dirty, locked, merged, missing, or outside the root, whether report files are separated from dirt, and whether global skill links point into a worktree.
- **Scope:**
  - `src/cli.ts`: add `worktree --check [--target <name>]...` dispatch and help.
  - `src/core/worktree.ts`: new Effect audit functions for main-checkout resolution, canonical paths, default branch, main checkout, root resolution/ignore, registered worktree parsing/classification, report-artifact classification, link inspection, and structured report output.
  - `src/core/worktree-command.ts`: argument parser for `--check` and `--target`, deterministic renderer for fail/info/remediation lines, and exit mapping that keeps expected failures out of `runCli`.
  - `src/core/worktree.test.ts` and `src/core/worktree-command.test.ts`: temp git repositories, linked worktrees, invocation from linked worktree and subdirectory, symlinked temp paths, fake home targets, snapshot read-only assertions, remediation lines for every failure class, non-default `--target` link remediation, non-shipped link entry ignored, locked missing worktree remediation, temp-home remediation integration that runs `runLinkCommand` with the printed `--force --target <target>` flags and reruns the audit to clear default and non-default target failures, no-stack-trace shape, output and exit assertions.
  - `src/core/readme.test.ts`, `src/core/docs-site.test.ts`, `src/core/link-check.test.ts`/`link-command.test.ts` only if shared helpers are touched: update expected command copy and add coverage.
  - `README.md`, `docs/PLAN.md`, `AGENTS.md`, `site/src/pages/reference.ts`, `site/src/pages/getting-started.ts`: document command, root rule, failure and info policy, and examples.
  - `GLOSSARY.md`: already updated with `Worktree root` and `Worktree audit check` terms.
- **Behavior and failure paths:** All cases in the behavior model above, including non-git directory, invocation from a subdirectory and linked worktree, canonicalization under symlinked temp paths, missing origin HEAD, detached or wrong main branch, report-only untracked state, tracked report modification, missing ignore entry, invalid or duplicate AGENTS override, worktree outside root, missing/prunable/locked/dirty/unreadable worktree, locked missing or prunable worktree, detached worktree branch, missing target directory, unreadable target directory, shipped-ID symlink into a worktree on a default or non-default target, non-shipped symlink ignored, dangling shipped-ID symlink into a worktree, invalid flags with no stack trace, and clean exit 0.
- **Acceptance criteria:**
  - `pnpm dev worktree --check` runs and reports all required sections in deterministic order with exit 0 for clean or info-only and 1 for any failure.
  - Main checkout is taken from the first `git worktree list --porcelain` entry and audited correctly when invoked from a linked worktree or subdirectory; path containment handles canonical macOS temp paths.
  - Each failure class prints its defined remediation line from the remediation contract, including `--force --target <target>` for non-default and default link targets and unlock-then-prune for locked missing or prunable worktrees, with advisory or manual cases labeled as such.
  - Link failures cover shipped skill IDs only, ignore non-shipped entries, and the printed `--force --target <target>` remediation clears the failure in a temp-home integration test for default and non-default targets.
  - Main checkout, default branch, root/override, ignore check, worktree states, report exemption, and link warnings match the decisions above.
  - Invalid arguments and git/read failures render stderr events with exit 1 and no stack trace through `runCli`.
  - Read-only snapshot tests prove no files, git index, refs, symlinks, worktree metadata, or home link targets changed.
  - Docs, help, README, docs/PLAN, AGENTS, and both site pages describe the command and rules; tests assert the copy.
  - `pnpm check` passes.
- **Verification:** `pnpm check`; targeted `pnpm vitest run src/core/worktree.test.ts src/core/worktree-command.test.ts src/core/readme.test.ts src/core/docs-site.test.ts`; `pnpm dev worktree --check` in this repo shows expected current drift (exit 1 non-zero) and leaves `git status` and `git worktree list` unchanged; `pnpm dev worktree --bogus` exits 1 with stderr error/remediation lines and no stack trace; temp-repo fixtures verify clean and failing cases.
- **Docs updates:** `README.md`, `docs/PLAN.md`, `AGENTS.md`, `site/src/pages/reference.ts`, `site/src/pages/getting-started.ts`; `GLOSSARY.md` terms were written during planning. Update `src/core/readme.test.ts` and `src/core/docs-site.test.ts`.
- **Depends on:** approved plan and spec; repository facts above; no new package dependency, migration, or configuration credentials.
- **Rollback or stop:** Remove the `worktree` CLI branch, new core modules/tests, and doc rows; no user data or generated bundles are affected. Stop if a check cannot be made read-only, if output/exit behavior requires a product choice not covered here, or if link scanning needs project-scope scope.

## Risks and stop points

- `git status` may refresh the index unless `--no-optional-locks` is used; snapshot tests must assert index and git directory unchanged.
- Resolving `<repo>` from the current checkout instead of the first `git worktree list` entry would audit the wrong branch or files; tests must run the check from a linked worktree and a subdirectory.
- Filesystem path spellings can differ between Node and git, especially `/var` versus `/private/var` on macOS; canonical path tests and real-path resolution must prevent false containment failures.
- `runCli` prints `Cause.pretty` on failures; tests must prove invalid flags and git errors render as stderr events with no stack frames for this command while leaving existing `link` behavior unchanged.
- Failure lines and remediation text can drift; table-driven tests must cover every remediation-contract row, including advisory-only cases.
- Worktree parsing across git versions can miss fields; keep parsing limited to documented porcelain keys and test locked, prunable, detached, and normal entries.
- Path containment must use normalized relative checks with separators, not prefix strings, so `.worktrees-old` does not match `.worktrees`.
- Symlink target detection can false-positive outside repos or include main checkout links; resolve and compare against linked worktree roots only, scope entries to shipped skill IDs, and ignore non-shipped names.
- Link remediation without `--force` treats a worktree target outside `<repo>/skills` as a collision; the temp-home integration test must run the printed flags and confirm the audit clears.
- Merged detection ignores squash merges; document it as informational and defer richer detection.
- A repo with no `origin/HEAD` fails until `git remote set-head origin -a`; this is intentional and clearly remediated.
- Stop before implementation if the plan requires mutation, JSON output, project-scope links, or a nonliteral AGENTS parser; those exceed the confirmed first slice.

## Open questions

None. The five planning questions were answered yes on 2026-12-24; remaining implementation formatting details belong in the spec.
