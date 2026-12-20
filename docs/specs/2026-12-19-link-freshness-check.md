---
title: Read-only installed link freshness check
status: active
date: 2026-12-19
---

# Read-only installed link freshness check

## Problem

Shipped skills can become invisible in active harness sessions when installed target directories lag behind the repository. `pnpm dev link` already creates, updates, and prunes repo-owned symlinks, but it only acts when a human runs it. There is no read-only way to ask whether default or selected targets match the shipped skill set, and `pnpm check` does not inspect real home-directory installs because CI has none.

After the idea-inbox slice shipped, both default targets on this machine still held only the 14 earlier symlinks and no `idea-inbox`, and this OpenCode session did not expose the new skill. The maintainer needs a safe diagnostic that reports missing, mismatched, stale, and colliding links without changing anything, then points to the existing repair command. Real-harness discovery and model-backed trigger smoke checks remain out of scope for this first slice.

## Goals and success signals

- `pnpm dev link --check` reports target freshness and drift categories without writing to target directories.
- A clean selected target set exits 0; any missing, mismatched, or stale repo-owned link, collision, missing target directory, or read error exits 1.
- A missing target directory is reported as drift and is not created by check mode.
- Running `pnpm dev link` repairs missing, mismatched, and stale repo-owned links; once collisions are resolved by hand and read errors are cleared, `pnpm dev link --check` exits 0.
- After rollout, the two default targets on this machine contain all shipped skills at rollout time (currently 15) including `idea-inbox`, and the manual validation note records the before and after results.
- Automated tests stay isolated in temporary directories and never inspect or modify real home-directory links.

## Users and use cases

- The maintainer checks installed links after pulling new skills, switching checkouts, adding a skill, or noticing that a session is missing a skill.
- The maintainer uses the diagnostic to decide whether to run `pnpm dev link` or resolve a real path collision by hand.
- The maintainer reads check output as a local-only report; no CI job, agent workflow, or JSON consumer depends on it in this slice.

## Requirements

1. The `skills link` command accepts a boolean `--check` option, so the repository command `pnpm dev link --check` invokes check mode.
2. Check mode accepts the same target selection flags as mutating `link`: default targets `claude` and `agents`; repeatable or comma-separated `--target <name>`; `--all-targets`; and `--project`. Duplicate targets collapse preserving first occurrence, and `--all-targets` replaces any explicit target list, matching `parseLinkArgs` and `linkSkills`. Unknown target names and unknown options still fail with a clear error and perform no writes.
3. Check mode is strictly read-only: it never creates target directories, never creates, updates, or removes symlinks or files, and never calls the mutating link path.
4. Combining `--check` with `--force` exits non-zero with a clear error and performs no writes.
5. A selected target directory that does not exist is treated as drift. Check mode reports every shipped skill ID as missing for that target and exits 1 without creating the directory.
6. For each shipped skill ID in an existing target directory, a missing path is classified as `missing`, and a symlink whose resolved target path equals the expected shipped skill source path is classified as `current`. Symlinks are classified by their resolved target path even if that destination does not currently exist; directory read, `lstat`, or `readLink` failures are read errors.
7. A repo-owned symlink under a shipped skill ID whose resolved target path differs from the expected shipped source is classified as `mismatched`. Repo-owned means the resolved target path equals this repo's skills root or resolves under it. A repo-owned symlink in the target directory whose name is not a shipped skill ID is classified as `stale`.
8. A shipped skill ID whose target path exists as a non-symlink real file or directory is classified as `collision`. A shipped skill ID symlink whose resolved target path does not equal this repo's skills root and does not resolve under it is classified as `collision`, including paths elsewhere in this repo outside `skills/`. Entries whose resolved target path is not repo-owned, including unrelated directories and symlinks, are ignored.
9. Check mode inspects only shipped skill IDs from `skills/`; draft and deprecated skills are never expected or installed and do not affect the result.
10. Check mode exits 0 only when every selected target has zero missing, mismatched, stale, and collision entries and no read errors. It exits 1 when any selected target has a missing, mismatched, stale, or collision entry, a missing target directory, or a read error.
11. Text output writes one summary line per selected target to stdout in target selection order with the exact shape `<target> <dir>: <current> current, <missing> missing, <mismatched> mismatched, <stale> stale, <collisions> collisions`.
12. For every non-current entry, text output writes a detail line to stdout with the category, skill ID, and path: `missing <id> at <path>`, `mismatched <id> at <path>`, `stale <id> at <path>`, or `collision <id> at <path>: <reason>`. Detail lines appear immediately after that target's summary line and before the next target's summary, in category order `missing`, `mismatched`, `stale`, `collision`, and sorted lexicographically by ID within each category, with a non-empty collision reason. Summary and detail lines are the only drift output on stdout; read errors and CLI failures go to stderr.
13. Check mode uses the same target names, default target names, path resolution, and repo-owned symlink ownership rules as mutating `link`, including resolved target equality with this repo's skills root; it adds no new target names or path layouts.
14. Check mode never repairs, prompts, invokes mutating `link`, or prints a repair hint in drift output. `README.md` directs the user to `pnpm dev link` for repair and states that collisions require resolving the conflicting path before linking and read errors must be cleared. CLI errors for invalid options or option combinations exit non-zero with a clear error on stderr.
15. `pnpm dev link --check` is local-only: it is not added to `pnpm check`, CI, or a new package script, and existing `pnpm check` behavior stays unchanged.
16. `README.md` documents `pnpm dev link --check`, its read-only local-only behavior, exit codes, output categories, deterministic output shape, and repair through `pnpm dev link`.
17. Automated tests use temporary repo, home, and project directories and cover clean targets, missing target directories, every drift and collision classification, ignored unrelated entries, target selection flags and defaults, duplicate collapse and `--all-targets` precedence, `--check --force`, exit codes, deterministic output lines and streams, and filesystem no-write snapshots. No test inspects or changes real home-directory links.
18. Existing mutating `link` behavior stays unchanged when `--check` is absent: default targets, target flags, link creation, pruning, collision reporting, `--force` replacement, exit codes, and existing link tests still pass.
19. After implementation, rollout runs `pnpm dev link` on this machine, verifies `pnpm dev link --check` exits 0 once any collisions are resolved by hand and read errors are cleared, confirms `idea-inbox` and all shipped skills at rollout time (currently 15) are linked in both default targets, and records the before and after counts in a manual validation note under `docs/reports/`.
20. This slice does not perform or claim harness discovery or trigger smoke checks. R16 remains open, no supported-harness matrix is added, and no docs claim all harnesses were tested.

## Acceptance criteria

- [ ] `skills link --check` is recognized from `pnpm dev link --check`, appears in help or docs, and runs without invoking the mutating link path.
- [ ] Check mode with no target flags selects `claude` and `agents`; `--target` with repeatable or comma-separated names, `--all-targets`, and `--project` resolve the same directories as mutating link; duplicate targets collapse preserving first occurrence; `--all-targets` replaces explicit targets; unknown targets and unknown options fail nonzero with no writes.
- [ ] `--check --force` exits nonzero with a clear error and leaves target directories unchanged.
- [ ] Filesystem snapshots before and after check mode are identical for clean targets, drift cases, collision cases, and missing target directories, including no directory creation.
- [ ] A missing target directory reports every shipped skill ID as missing for that target, exits 1, and remains absent.
- [ ] Temp-dir tests classify missing shipped IDs as `missing`, correct shipped symlinks as `current`, repo-owned symlinks to the wrong path inside the skills root as `mismatched`, repo-owned symlinks with non-shipped names as `stale`, real files or directories at shipped paths as `collision`, shipped symlinks pointing outside this repo's skills root (including elsewhere in the repo) as `collision`, shipped symlinks whose resolved destination is dangling under the skills root as `mismatched`, repo-owned links resolving exactly to the skills root as owned, and unrelated entries outside the skills root as ignored.
- [ ] Tests with draft and deprecated directories present confirm check mode expects only shipped skill IDs.
- [ ] Clean selected targets exit 0; any missing, mismatched, stale, collision, missing target directory, or read error exits 1; directory, `lstat`, or `readLink` failures are read errors reported with path or operation on stderr.
- [ ] Output matches the exact summary line shape per target on stdout in target order, emits `<current> current, 0 missing, 0 mismatched, 0 stale, 0 collisions` for an all-current target fixture with the fixture's shipped skill count as `<current>`, and emits no detail line for current entries.
- [ ] Detail lines match the exact category, ID, and path shapes on stdout, appear immediately after that target's summary and before the next target's summary, follow category order `missing`, `mismatched`, `stale`, `collision`, are sorted by ID within each category, and include a non-empty reason on collision lines; stdout contains no repair hint for drift or collision.
- [ ] Check mode ignores draft and deprecated skills and adds no new target names or path layouts relative to link.
- [ ] Check mode never repairs, prompts, invokes link, or prints a repair hint in drift output; `README.md` documents repair through `pnpm dev link`, collision resolution at the conflicting path, and clearing read errors, and CLI invalid-usage errors are clear stderr errors.
- [ ] `package.json`, `pnpm check`, and CI configuration have no added link-check invocation, and `pnpm check` behavior is unchanged.
- [ ] `README.md` documents `pnpm dev link --check`, its read-only local-only behavior, exit codes, output categories, and repair path.
- [ ] New automated tests use only temporary directories and cover all check behaviors, while existing mutating `link` tests and `pnpm check` pass.
- [ ] Mutating `link` with no `--check` keeps current default targets, target flags, linking, pruning, collision handling, `--force` replacement, output counts, and exit codes.
- [ ] A manual validation note under `docs/reports/` records the real rollout: pre-link check drift counts, the `pnpm dev link` run, any hand-resolved collisions, post-link `pnpm dev link --check` exit 0, and all shipped skills at rollout time (currently 15) including `idea-inbox` linked in both default targets.
- [ ] The change contains no harness discovery or trigger smoke check, no supported-harness matrix, and no claim that R16 is resolved.

## Non-goals

- No harness discovery smoke check, model-backed trigger check, session diagnostic skill, or supported-harness matrix in this slice.
- No change to default target names, target directory layouts, symlink-only v0 install mode, or accepted ADR 0005 decisions.
- No copy installs, lockfiles, content hashes, snapshot installs, or public distribution path.
- No auto-repair from check mode, dry-run mutation plan, or automatic invocation of the repair command.
- No JSON output or new machine-readable report format for the check command.
- No addition to `pnpm check`, CI, pre-commit hooks, or a new package script.
- No changes to `setup-repo`, `ReportSchema`, tracker state, or existing dated artifacts outside this work's own documents and reports.

## Decisions

- **Scope is the deterministic check only.** Harness discovery and trigger smoke checks are deferred to a later slice so this spec needs no auth, model budget, or unavailable Codex and Cursor environments.
- **Interface is `skills link --check`.** Sharing the existing link command's flags, target resolution, and ownership rules avoids duplicating target path knowledge and keeps repair discovery in one command family.
- **Local-only, not CI.** CI and clean environments have no installed home-directory targets, so adding the check to `pnpm check` would fail for the wrong reason. The repository documents `pnpm dev link --check` as the local diagnostic.
- **Strict read-only semantics.** Check mode never creates even a missing target directory, classifies a missing directory as all skills missing, rejects `--check --force`, and never repairs. Missing target directories being drift was chosen over treating them as unconfigured because the default targets are expected to exist after initial link setup.
- **Text output only.** Deterministic summary and detail lines plus exit codes satisfy the local user need now. JSON can wait until an automation consumer exists.
- **Explicit rollout.** Automated tests stay in temp directories; a manual validation note records refreshing this machine's default targets and confirming the new skill is linked.

## Open questions

None.

## Risks and rollback

- Refactoring shared target and symlink helpers could regress mutating `link`. Mitigate by sharing read-only classification or lookup helpers without changing mutating behavior, keeping existing link tests, and adding regression checks that `link` without `--check` behaves the same.
- Local checks can be noisy if users have unrelated entries in target directories. Mitigate by ignoring entries outside this repo's skills root and reporting only repo-owned drift or collisions at shipped IDs.
- Directory, `lstat`, or `readLink` failures could be misclassified. Treat those as read errors with path or operation evidence and exit 1. A dangling symlink is not a read error; classify it by its resolved target path as `mismatched`, `stale`, or `collision`.
- Real home-directory rollout can collide with unrelated files. Mitigate by recording pre-existing collisions before repair and resolving any real path conflict by hand instead of force overwriting it.
- Rollback is revertible: remove the flag and documentation, and keep symlinks managed by the existing `pnpm dev link` command. No data migration or persistent state exists.
