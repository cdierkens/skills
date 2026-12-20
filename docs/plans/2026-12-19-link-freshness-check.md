---
title: Read-only installed link freshness check implementation plan
status: active
date: 2026-12-19
---

# Read-only installed link freshness check implementation plan

## Source

- Spec: `docs/specs/2026-12-19-link-freshness-check.md`
- Brief: `docs/briefs/2026-12-19-link-freshness-and-harness-checks.md`
- Challenge: `docs/reports/challenge-artifact-plan-2026-12-19-link-freshness-check-round-2.report.json`

## Approach and decisions

Add a read-only check mode to the existing `skills link` command rather than a new command family. The existing link code already owns target names, default targets, path resolution, shipped-skill discovery, repo-owned symlink ownership, and collision rules. Check mode should reuse those rules through a read-only core path and render deterministic text output, leaving mutating `linkSkills` behavior intact.

Keep the CLI layer thin. Extract link option parsing and command execution into a testable core command seam, for example `src/core/link-command.ts` exporting `parseLinkArgs` and a `runLinkCommand` result with ordered `stdout` lines, ordered `stderr` lines, and an exit code. `src/cli.ts` becomes a thin caller that writes those lines to the proper stream and returns the exit code. This gives tests exact stream and exit parity for both check mode and unchanged mutating `link` behavior without importing a side-effecting CLI entrypoint.

Use a narrow read-only filesystem probe seam for check mode, backed by `FileSystem` in production. Tests can wrap real temp filesystems and inject typed failures for directory reads, `lstat`, and `readLink` so read-error handling and no-write behavior are deterministic. Check mode will run only on local invocation, never from `pnpm check` or CI.

Split delivery into two vertical slices. Slice 1 ships the complete `pnpm dev link --check` command, deterministic output and tests, and README documentation. Slice 2 is the explicit manual rollout that refreshes this machine's default links so `idea-inbox` becomes installed, then records the before and after evidence in a manual validation note. Automated tests never touch real home directories.

## Rejected alternatives

- **Separate `skills doctor` command or repo-only script.** Rejected because it would duplicate target mappings, ownership rules, and flag semantics from `src/core/link.ts` and `src/cli.ts`.
- **Adding `--check` to `pnpm check` or CI.** Rejected because CI and clean environments have no installed home-directory skill targets and would fail on expected missing links.
- **Making check mode repair drift or print repair hints on stdout.** Rejected because the spec requires strict read-only behavior and exact stdout output; `pnpm dev link` remains the repair command and README carries the repair guidance.
- **JSON or machine-readable check output.** Rejected for this slice because there is no automation consumer today; text output plus exit codes satisfies the local diagnostic use case.
- **Including harness discovery or trigger smoke checks.** Rejected for this slice because real harness verification needs auth, cost, and unavailable Codex and Cursor environments that the spec explicitly defers.
- **Testing exact CLI output only through a subprocess harness.** Rejected as the primary seam because a core `runLinkCommand` result can assert ordered stdout/stderr lines and exit codes deterministically with temp directories; the real CLI wrapper stays a thin printing adapter.
- **Inducing read errors only with filesystem permissions or races.** Rejected because failure injection through the read-only probe seam makes directory, `lstat`, and `readLink` failures deterministic across environments.

## Repo facts

- `src/cli.ts:16-32` lists the four CLI commands and link options; `parseLinkArgs` at lines 34-80 handles `--project`, `--force`, `--all-targets`, `--target`, and `--target=`, with `--all-targets` replacing explicit targets at lines 76-78 and defaults `claude` and `agents` at line 77.
- `src/cli.ts:156-185` wires `link`, calls `linkSkills`, prints per-target summary counts to stdout, collisions and errors to stderr, and returns exit code 1 when collisions or errors exist.
- `src/core/link.ts:5-40` defines seven global target names and seven project-local paths and exports `defaultTargetNames` as `claude` and `agents`. `resolveTargetDir` at lines 223-233 resolves the selected target directory from home or project roots.
- `src/core/link.ts:67-221` is the mutating path: it creates target directories, scans repo-owned stale links, creates missing skill symlinks, replaces mismatched repo-owned symlinks, and reports collisions. Repo-owned ownership checks at lines 130-133 and 188-190 treat paths equal to or under the `skills/` root as owned.
- `src/core/link.ts:79` loads shipped skills through `getShippedSkills`, so draft and deprecated trees are excluded from installed IDs.
- `src/core/link.test.ts:58-191` already has three `@effect/vitest` tests with temp repo, home, and project directories covering promoted-only linking, stale link pruning, second-run idempotence, collisions, project scope, and `--force` replacement. There is no test for a read-only check path or option parsing.
- `package.json:12-25` defines `dev` and `link` scripts and `check` as lint, typecheck, test, build, validate, and generated freshness. `AGENTS.md:20-29` documents the command list and mandatory Effect guardrails; tests use `@effect/vitest` beside source.
- `README.md:39-52` documents commands and link targets but not `link --check`.
- `docs/adr/0005-symlink-install-targets.md:12-23` fixes v0 symlink-only behavior, default and optional targets, project-local paths, replacement and pruning rules, and collision reporting.
- Live local state on 2026-12-19: `~/.agents/skills` and `~/.claude/skills` each hold 14 repo-owned symlinks and no `idea-inbox`; `claude` 2.1.326, `opencode` v2.6.5, `copilot` 1.0.129, and `gemini` 0.42.0 are installed while `codex` and `cursor` are absent. This state is a rollout snapshot, not a test dependency.

## Slices

### Slice 1: Read-only `link --check` command, deterministic output, tests, and README docs

- **Value:** A maintainer can run `pnpm dev link --check` to see whether selected installed targets match the shipped skill set without creating, updating, or deleting any files. Missing, mismatched, stale, and collision drift are listed deterministically and exit non-zero while a clean target set exits 0.
- **Scope:**
  - Add a read-only core check path that shares target names, defaults, path resolution, `getShippedSkills`, and repo-owned symlink ownership rules with `linkSkills`. It must never create target directories or write symlinks, and missing target directories must be reported as all shipped IDs missing without creating them.
  - Classify shipped IDs as `current`, `missing`, `mismatched`, or `collision`; classify repo-owned non-shipped symlinks as `stale`; ignore non-repo-owned entries. Treat resolved target equality with the skills root as owned and classify dangling symlinks by resolved target path. Directory, `lstat`, and `readLink` failures are read errors.
  - Add `--check` to link option parsing and top-level CLI help, keep target flag behavior identical to mutating link, collapse duplicates preserving first occurrence, let `--all-targets` replace explicit targets, reject `--check --force` non-zero with a clear stderr error and no writes, and accept no new package script.
  - Render one summary line per selected target to stdout in target order using the exact shape `<target> <dir>: <current> current, <missing> missing, <mismatched> mismatched, <stale> stale, <collisions> collisions`. Emit detail lines immediately after their target summary, in category order `missing`, `mismatched`, `stale`, `collision`, sorted lexicographically by ID within category, with non-empty collision reasons. Emit no repair hint on drift; send read errors and CLI failures to stderr. Exit 0 only when all selected targets are clean, otherwise 1.
  - Extract link option parsing and command execution into a testable core module, `src/core/link-command.ts`, with `parseLinkArgs` and a `runLinkCommand` result carrying ordered stdout lines, ordered stderr lines, and an exit code. Keep `src/cli.ts` as the thin help, presentation, and exit-code adapter. Preserve exact mutating link output and exit behavior through that seam.
  - Add a narrow read-only filesystem probe seam for check mode backed by `FileSystem` in production. A test probe can delegate to real temp files while injecting typed failures for target directory reads, `lstat`, and `readLink` calls so each read-error path is deterministic and proven to write nothing.
  - Add `src/core/link-check.test.ts` for temp-dir check behavior: clean targets, all-current summaries, missing target dirs, missing/mismatched/stale/collision cases, dangling links, skills-root equality, ignored unrelated entries, draft/deprecated exclusion, filesystem no-write snapshots, and injected directory/`lstat`/`readLink` failures with stderr path or operation evidence and exit codes. Keep existing `src/core/link.test.ts` mutating behavior tests unchanged and passing.
  - Add `src/core/link-command.test.ts` for `parseLinkArgs` and `runLinkCommand` exact stdout/stderr lines and exit codes: defaults, repeatable and comma `--target`, duplicate collapse preserving first occurrence, `--all-targets` replacing explicit targets, unknown target and option errors, `--check --force`, check summary and detail ordering and streams, read-error stderr routing, and unchanged mutating link output and exit codes for link, prune, collision, force, and second-run cases.
  - Update `README.md` command and link sections to document `pnpm dev link --check`, read-only local-only behavior, exit codes, output categories and line shapes, repair through `pnpm dev link`, collision resolution at the conflicting path, and clearing read errors. Also update `docs/PLAN.md:160-171` link command synopsis and behavior bullet to mention the read-only local-only `--check` mode. Do not add it to `pnpm check`, CI, or `package.json` scripts.
- **Touches:** `src/core/link.ts`, new `src/core/link-command.ts`, `src/cli.ts`, `src/core/link.test.ts`, new `src/core/link-check.test.ts`, new `src/core/link-command.test.ts`, `README.md`, `docs/PLAN.md`.
- **Acceptance criteria:** Spec requirements 1-18 and 20 pass: check mode is read-only with exact target flag behavior, missing-dir drift, classification and exit rules, deterministic stdout detail ordering and stderr routing, shared ownership rules, no repair hints, local-only integration, README docs, temp-dir tests, and unchanged mutating link behavior. Draft and deprecated skills are not expected; `--check --force` fails without writes; exit 0 only for clean selected targets.
- **Verification:**
  - `pnpm exec vitest run src/core/link.test.ts src/core/link-check.test.ts src/core/link-command.test.ts` passes for existing link behavior, all new check behavior, injected read errors, exact output streams and exit codes, and unchanged mutating link output and exit behavior.
  - `pnpm lint && pnpm typecheck && pnpm build && pnpm dev validate` pass with no Effect guardrail exceptions and 15 or more validated skills.
  - `pnpm check` passes.
  - `pnpm dev --help` shows `--check` in link options; running `pnpm dev link --check --target claude --project` in the repo root returns exit 1 for missing project targets without creating `.claude/skills` if that directory is absent before the run.
  - `git diff --exit-code -- package.json .github/workflows/ci.yml` exits 0, proving no check or CI integration was added.
- **Docs updates:** `README.md` Commands/Link sections document check mode, local-only behavior, output categories and exit codes, and repair guidance; `docs/PLAN.md:160-171` command synopsis and link bullet mention read-only local-only `--check` behavior, output, and exit codes.
- **Depends on:** None.
- **Rollback or stop:** Remove the `--check` option, read-only helper, tests, and README section; existing mutating link behavior remains intact. Stop if sharing helpers cannot preserve current `linkSkills` behavior or if a test cannot cover exact output and no-write behavior without touching real home directories.

### Slice 2: Manual rollout refresh local default links and record validation

- **Value:** The maintainer's default harness targets contain all currently shipped skills including `idea-inbox`, `pnpm dev link --check` reports clean for both default targets, and a manual validation note records the real before and after evidence.
- **Scope:**
  - Confirm shipped skill count and IDs with `pnpm dev validate` and `pnpm dev list --markdown`, then run `pnpm dev link --check` with default targets and record exit code, summary lines, and drift details. Do not run automated tests against real home directories.
  - Resolve any real path collision by hand instead of force overwriting it. If no unexpected collision exists, run `pnpm dev link` once for default targets and record its output.
  - Re-run `pnpm dev link --check` and verify exit 0 with current counts matching the shipped skill count for both default targets. Verify all shipped skill IDs, including `idea-inbox`, have repo-owned symlinks in both `~/.claude/skills` and `~/.agents/skills`; record observed link counts and any hand-resolved collisions.
  - Write `docs/reports/manual-validation-link-freshness-check.md` with date, skill or command used, pre-link drift output, link output, any collision handling, post-link clean output, shipped skill count at rollout time, and explicit confirmation that automated tests do not depend on real home state.
- **Touches:** `docs/reports/manual-validation-link-freshness-check.md`, local symlinks under `~/.claude/skills` and `~/.agents/skills` through the existing `pnpm dev link` command. No source or test files unless verification finds a defect, in which case return to Slice 1 through `implement-ticket`.
- **Acceptance criteria:** Spec requirement 19 and its acceptance criterion pass: pre-link check drift counts are recorded, `pnpm dev link` run is recorded, any hand-resolved collision is recorded, post-link `pnpm dev link --check` exits 0, and all shipped skills at rollout time (currently 15) including `idea-inbox` are linked in both default targets; the manual note exists under `docs/reports/`.
- **Verification:**
  - Before refresh: `pnpm dev link --check` shows the real pre-link drift and exits 1 without modifying targets.
  - After `pnpm dev link`: `pnpm dev link --check` exits 0 and its summary lines show the shipped count as current in both `claude` and `agents` with zero drift and zero collisions.
  - `readlink ~/.claude/skills/idea-inbox` and `readlink ~/.agents/skills/idea-inbox` resolve to `skills/sdlc/idea-inbox` under this repo, and all shipped IDs are present in both targets.
  - `pnpm check` remains green after rollout because no source or generated files changed.
- **Docs updates:** New manual validation note at `docs/reports/manual-validation-link-freshness-check.md`; no dated active record or ADR is rewritten.
- **Depends on:** Slice 1: Read-only `link --check` command, deterministic output, tests, and README docs.
- **Rollback or stop:** If a real collision remains after hand resolution, stop and report it instead of using `--force`. Links can be refreshed again with `pnpm dev link`; the manual note can be removed if rollout is abandoned. Do not change target paths, add native harness targets, or edit `setup-repo` during rollout.

## Risks and stop points

- Shared helper refactoring could regress mutating `link`. Stop if existing link tests or new regression tests show changed creation, pruning, collision, `--force`, output, or exit behavior without `--check`.
- Output ordering or stream differences could make tests brittle. Stop and reconcile against the spec's exact summary lines, category order, per-target detail placement, and stdout/stderr rules before writing README examples.
- Read errors or dangling symlinks could be misclassified. Stop if tests cannot distinguish directory, `lstat`, and `readLink` failures from symlink target classification.
- Local rollout may expose an unexpected real collision or different shipped skill count after an open PR merges. Record the actual rollout-time count and resolve collisions by hand; do not force overwrite or edit unrelated repo files.
- The plan adds no trigger smoke checks or harness support claims. R16 stays open, and any harness discovery work belongs to a later discovery or spec.

## Out of scope

- No harness discovery or trigger smoke tests, no session diagnostic skill, and no supported-harness matrix.
- No JSON output, auto-repair, dry-run mutation plan, or new package script.
- No adding the check to `pnpm check`, CI, pre-commit hooks, or `package.json`.
- No changes to target names, target path layouts, symlink-only install behavior, copy or snapshot installs, lockfiles, or public distribution.
- No changes to `setup-repo`, `ReportSchema`, tracker state, existing dated artifacts, or ADR 0005 decisions.
