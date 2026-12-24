---
title: Automatic ticket worktrees and cleanup
status: active
date: 2026-12-24
---

# Automatic ticket worktrees and cleanup

## Ticket

GitHub issue #60: https://github.com/cdierkens/skills/issues/60

Combines the scope of #59 (worktree repair actions) and #61 (worktree environment and link policy), both closed as folded into #60 on 2026-12-24.

Problem: worktree use is optional in the SDLC. The main checkout can drift off the default branch, worktrees can land outside a standard ignored root, fresh worktrees lack ignored files and generated output, and nothing owns safe cleanup, report preservation, or global skill-link handling after release.

Intended outcome: make a standard ignored ticket worktree the default for ticket work, keep the main checkout on the default branch, prepare each worktree for work, and remove it safely after release. Provide explicit worktree commands for creation, safe repair, and verified removal while keeping the existing read-only audit.

Done criteria:

- `pnpm dev worktree --create <branch>`, `--apply`, and `--remove <branch> --merged-head <sha>` exist alongside unchanged `--check` behavior.
- A ticket worktree is created at plan start, used through validation, and removed after release cleanup under the confirmed safety rules.
- Main checkout branch guard, declared ignored-file copy, install, codegen, baseline check, link policy, report preservation, and setup-repo gitignore support work and are documented.
- Tests, evals, docs, generated bundles, and `pnpm check` pass.

## Scope and non-goals

In scope:

- Extend `pnpm dev worktree` with explicit `--create`, `--apply`, and `--remove` actions and share root, default-branch, path, status, report-artifact, and link logic with the existing `--check` audit.
- Add `Worktree include:` config parsing in `AGENTS.md`, copy declared gitignored files on create, run package-manager install, optional `codegen`, and optional `typecheck` baseline, and fail setup on the first failed command or ambiguous manager configuration.
- Guard and auto-switch the main checkout to the resolved default branch when clean apart from exact report artifacts; stop on tracked or unrelated changes.
- Fetch origin's default branch before creation, create the branch at `<worktree-root>/<branch>` from `refs/remotes/origin/<default>`, and stop if fetch or creation fails.
- Safe repairs in `--apply`: switch a clean main checkout to the default branch, append a missing root ignore entry, prune unlocked stale metadata, relink shipped-skill symlinks pointing into worktrees from main, remove ancestor-merged clean worktrees, preserve exact reports, and delete their merged local branches using checked forced branch deletion.
- Verified release removal in `--remove <branch> --merged-head <sha>` for squash merges: validate branch worktree, head, cleanliness, unlock state, report preservation, targeted link relinking across all known global targets, non-force worktree removal, and checked local branch deletion.
- Update stage skills (`write-plan`, `write-spec`, `implement-ticket`, `review-change`, `verify-change`, `release-change`, `production-follow-up`), `setup-repo` ignore handling, this repo's `.gitignore`, `AGENTS.md`, `docs/SDLC.md`, `docs/agents/release.md`, `README.md`, `docs/PLAN.md`, site copy, tests, and evals.
- Add `GLOSSARY.md` terms `Ticket worktree` and `Worktree include` and `docs/adr/0021-automatic-ticket-worktrees.md`, already written during the confirmed 2026-12-24 planning session.

Non-goals:

- #62 skill version stamping and bump checks.
- Native harness worktree roots or harness-specific integration; the repo-owned root remains authoritative.
- Force worktree removal, auto-unlock, or automated deletion of dirty, unrelated, locked, or unmerged worktrees.
- Replacing unrelated or external symlinks, creating missing global skill links, or removing stale links during cleanup; only shipped-skill symlinks that resolve into an affected worktree or the worktree root change.
- A local squash-merge detector or remote GitHub API lookup in the worktree command; release-supplied verified head evidence is authoritative for squash merges.
- Arbitrary setup commands from `AGENTS.md`; only package-manager conventions and declared ignored-file copying run.
- Automatic project-scoped links; existing `link --project` behavior stays unchanged and manual.
- Versioning, changesets, tags, or branch-protection changes.

## Behavior and systems model

Actors: `write-plan` starts a ticket worktree; `write-spec`, `implement-ticket`, `review-change`, and `verify-change` operate inside it; `release-change` runs from the main checkout and removes it after verified release; `production-follow-up` runs fallback cleanup; developers can run the explicit worktree actions manually.

Command surface:

- `pnpm dev worktree --check [--target <name>]...` remains read-only and deterministic, with its existing output and exit contract. Shared refactoring must not change existing `--check` strings, ordering, or read-only guarantees.
- `pnpm dev worktree --create <branch>` creates one ticket worktree, prepares it, and exits 0 only when creation and setup complete. It rejects `--target` and mixed modes as usage errors. It fails on missing/invalid default branch, unsafe main checkout, fetch failure, invalid or unignored root, existing branch or path, branch name that escapes the root, invalid include config, or any failed setup command.
- `pnpm dev worktree --apply` performs safe repairs across the local repo and all known global link targets, prints deterministic action and remaining-failure lines, and exits 0 only when no failures remain. It rejects `--target` and mixed modes. It never forces worktree removal, unlocks, or deletes dirty, unrelated, locked, unmerged, or outside-root worktrees.
- `pnpm dev worktree --remove <branch> --merged-head <sha>` performs verified release cleanup for one branch worktree. `--merged-head` is required with `--remove` and must be a full 40-character SHA; invalid combinations fail as usage errors on stderr with exit 1.
- `--target <name>` applies only to `--check` and keeps the existing target names and default (`claude`, `agents`). Mutation modes inspect all known global targets (`claude`, `agents`, `opencode`, `copilot`, `cursor`, `gemini`, `codex-legacy`) for shipped-skill symlinks into worktrees before cleanup so no known target is left dangling.
- Modes are mutually exclusive. Usage and read errors render as stderr events with exit 1 and no stack trace through `runCli`.

Shared repo and configuration rules:

- Main checkout is the first entry from `git worktree list --porcelain`; all main-checkout git commands run with `git -C <repo>`.
- Default branch resolves from `refs/remotes/origin/HEAD`; missing/unreadable fails with remediation `git -C <repo> remote set-head origin -a`.
- Root resolves from the default `<repo>/.worktrees` or one literal `Worktree root: <relative-path>` line in main `AGENTS.md`, using the existing canonical/symlink containment rules from `--check`. Invalid, duplicate, absolute, non-directory, unreadable, or escaping roots fail.
- Repeatable literal `Worktree include: <relative-path>` lines in main `AGENTS.md` each declare one path that must be repo-relative and resolve inside the main checkout; absolute or escaping paths fail config validation. Missing declared paths print an info line and are skipped. Present paths are copied only when gitignored; non-ignored paths are already tracked and print an info line instead of being overwritten.
- Include copying preserves relative path layout from main checkout into the worktree for regular files and directories; symlinks that escape the main checkout fail validation. Copy runs before install and codegen.
- Existing config syntax uses literal lines; no other `AGENTS.md` prose is interpreted.

Main checkout guard and fetch ordering:

- Creation order is: validate arguments and branch/root config; resolve main checkout and default branch; fetch origin's default branch; run main checkout guard; verify root ignore entry; create worktree. Fetch failure stops with no worktree, branch, or checkout changes.
- The guard inspects main checkout branch and status with `--no-optional-locks` so reads do not refresh the index. If main checkout is detached or on another branch and has no tracked changes and no unrelated untracked files (exact untracked `docs/reports/*.report.json` artifacts allowed), switch it to the default branch. After fetch, if the local default branch is missing, create it tracking `origin/<default>`. If main checkout has tracked changes or unrelated untracked files, stop with remediation to review and move or commit them first.
- `--apply` uses the same safe main-checkout branch repair using existing local and remote refs; it does not fetch. If the local default branch and `origin/<default>` ref are both missing, it fails with remediation. `--remove` does not fetch or switch the main checkout branch.

Create behavior:

1. Validate arguments and branch name, resolve main/default/root, fetch origin default, run the main checkout guard, verify the root with `git check-ignore`, and confirm the branch and target path do not already exist.
2. Create the worktree at `<worktree-root>/<branch>` with a new local branch `<branch>` from `refs/remotes/origin/<default>` preserving branch path segments. Parent directories under the ignored root may be created. Branch validation uses git ref rules and rejects paths that escape the root.
3. Copy declared gitignored includes from main to the worktree, then apply package setup rules below.
4. Print each setup step and final worktree path. If setup fails, stop on that command, leave the worktree in place for inspection, report the failed command and path, and exit 1. No generated files, code, or branch work are edited beyond setup.

Package setup rules:

- If no `package.json` exists at the worktree root, skip install, codegen, and baseline with info lines; creation succeeds.
- If `package.json` exists, parse it as JSON; invalid JSON fails setup. Determine manager from single root lockfile (`pnpm-lock.yaml` -> pnpm, `package-lock.json` -> npm, `yarn.lock` -> yarn) and optional `packageManager` field name before `@` (`pnpm`, `npm`, or `yarn`):
  - More than one known lockfile present fails as ambiguous.
  - An unsupported/malformed `packageManager` fails.
  - A `packageManager` name conflicting with the single lockfile fails.
  - Neither `packageManager` nor a known lockfile fails with remediation to declare one.
  - The agreed manager and lockfile names win; `packageManager` supplies the manager when no lockfile is present.
- Install command: pnpm `pnpm install --frozen-lockfile`; npm `npm ci`; yarn `yarn install --immutable` only when `packageManager` explicitly names Yarn major 2 or newer, otherwise `yarn install --frozen-lockfile`.
- If `package.json.scripts.codegen` is a non-empty string, run `<manager> run codegen`; otherwise skip with info. If `package.json.scripts.typecheck` is a non-empty string, run it as the baseline; otherwise skip with info. A non-string script value fails setup.
- Stop on the first failed install, codegen, or baseline command; no later setup command runs.

Apply behavior:

- Deterministic repair order: main checkout branch switch when safe; append the root ignore entry when missing; prune unlocked missing/prunable worktree metadata; relink shipped-skill symlinks pointing into any linked worktree from main across all known global targets; remove clean unlocked worktrees whose branch is ancestor-merged into local or remote default; report remaining failures with remediation and exit 1.
- Ignore repair appends the missing root-only entry (`/<relative-root>/`) to main checkout `.gitignore` and prints the exact line. It leaves a tracked `.gitignore` change for the developer to commit; the command reports that state. If `.gitignore` cannot be read or written, fail without partial truncation.
- Pruning runs `git worktree prune` only for unlocked stale metadata; locked missing/prunable worktrees stay failed with unlock-then-prune remediation.
- Targeted link repair inspects all known global targets and shipped-skill symlink entries whose resolved target is inside a linked worktree or the worktree root. Only those entries are replaced with symlinks to the main checkout's matching skill path; missing entries, external symlinks, stale links, and non-shipped names are left alone. Target directories are not created and external symlinks are never replaced. If relinking fails for an entry or target, removal of worktrees linked from it is skipped and the failure remains.
- Safe worktree removal in `--apply` requires: inside expected root, not main checkout, unlocked, tracked/untracked status clean except exact untracked `docs/reports/*.report.json`, branch ancestor of local or remote default, targeted link check/relink passes for all known global targets, and report preservation succeeds.
- For each removed worktree: move exact untracked report artifacts to main `docs/reports/` (same-content collision satisfied without overwrite; different-content collision refuses removal), run non-force `git worktree remove <path>`, delete the verified merged local branch with checked `git branch -D <branch>`, and print each action. Remaining dirty, unrelated, locked, unmerged, or outside-root worktrees stay in place.
- `--apply` prints the exact removal and repair actions before performing them and reports remaining blockers. It exits 0 when all discovered failures are repaired or only informational states remain; exits 1 if any failure remains.

Remove behavior:

- `--remove <branch> --merged-head <sha>` finds the linked worktree checking out `<branch>`; it must be inside the expected root, unlocked, and have worktree HEAD equal to the full 40-character merged head. Missing worktree, wrong branch, head mismatch, outside-root path, locked worktree, dirty tracked changes, unrelated untracked files, or missing `--merged-head` fail without removing anything.
- Validate state and report/link plan before mutation. Scan all known global targets for shipped-skill symlinks that resolve into this worktree and replace only those entries with links to the main checkout's matching skill path; stop without removing if any relink fails. Preserve exact reports with the same collision rule.
- Remove the worktree with non-force `git worktree remove <path>`. After successful worktree removal, delete the local branch with checked `git branch -D <branch>` because a squash-merged branch is not an ancestor and safe deletion rejects it; this forced branch flag is allowed only after the verified head, clean-tree, report, and link checks pass. Prune stale metadata if needed and print deterministic action lines. On any failure before removal, leave the worktree and branch intact; if non-force removal fails after report copy, leave existing artifacts and report the failure.
- `release-change` calls this after push, PR merge readback, merged-main checks, deploy, and post-release readback succeed, passing the reviewed full head SHA. Cleanup failure does not roll back the release; it is recorded in the release report, ticket worktree record, and follow-up evidence, and `production-follow-up` can run `--apply` as fallback.

Audit and preview contract:

- `--check` remains the non-mutating audit and preview: its existing lines report each linked worktree path with clean, dirty, locked, merged, missing, prunable, or outside-root state and any failing global links, which identifies apply and remove candidates and blockers without changing anything.
- `--apply` prints planned action lines before applying them and remaining failure lines after. `--remove` validates everything before mutating and prints blocker lines on refusal with no changes; no separate remove dry-run flag is added because `--check` is the preview and removal requires explicit `--remove` plus the verified head.

Ticket worktree record and stage lifecycle:

- Define a `## Worktree` section in the ticket body with exact literal lines: `- Branch: \`<branch>\``, `- Path: \`<repo-relative-path-from-main-checkout>\``, `- Status: \`active|cleanup-pending|removed\``, and `- Updated: \`<ISO-8601 timestamp>\``. Path uses POSIX separators relative to the main checkout root.
- `write-plan` writes this section after `--create` succeeds, sets Status `active` and Updated time, and updates the same section instead of duplicating it when replanning. `write-plan` records the branch and relative path in the plan Ticket section as well.
- `write-spec`, `implement-ticket`, `review-change`, and `verify-change` read the ticket's `Worktree` section through configured tracker operations, resolve the expected canonical worktree path against the main checkout, and require the current checkout to be inside that worktree with `git branch --show-current` equal to Branch. On missing, malformed, stale (path missing or branch mismatch), or wrong-checkout state, stop with remediation to create/enter the recorded worktree or fix the ticket record; never edit the main checkout branch. Their existing exact-report clean-tree exemption stays unchanged.
- `release-change` and `production-follow-up` run from the main checkout and read Branch and Path from the ticket record. After successful cleanup, `release-change` sets Status `removed` and Updated time. If cleanup fails or is skipped, it sets Status `cleanup-pending` with the failure evidence; `production-follow-up` retries fallback cleanup via `--apply` or `--remove` when applicable and updates Status `removed` before closing. If the section is missing or already `removed`, stages skip cleanup with an info line; malformed records stop with remediation.
- Why this record: ticket text is the shared tracker record across stages and checkouts, and plan files on the worktree branch are not present in the main checkout until merge, so release and follow-up need the branch and path in the ticket body.

Global link policy:

- Global harness links remain pointed at the main checkout. Docs and `AGENTS.md` state never to run global `pnpm dev link` from a worktree.
- Cleanup scans all known global targets for shipped-skill symlinks into the affected worktree or worktree root, replaces only those entries with links to the main checkout skill path, and stops removal on relink failure. Existing project-scoped `link --project` behavior stays optional and manual.

Output, errors, and generated files:

- New worktree command modes reuse the deterministic event renderer with stable `info`, `fail`, `action`, and `remediation:` lines and exact expected strings pinned in tests. Usage and read errors go to stderr; normal actions and info go to stdout.
- Expected failures render as events with exit 1 instead of failing through `runCli`, matching the existing worktree and link command boundaries.
- Setup/package commands use the injected `CommandRunner` service; tests can fake package scripts while using real temp git repos for git behavior.
- Skill script sources live under `src/skill-scripts/`; generated bundles are committed and refreshed with `pnpm dev build`.

## Approach and tradeoffs

Chosen approach: extend the existing Effect worktree core/command with shared path, config, status, and link logic plus three explicit mutation modes. Reuse `resolveRoot`, canonical path resolution, `parseStatus`, porcelain parsing, report matching, link target resolution, and event rendering; add small helpers for include config, main guard/fetch, setup detection, targeted link relinking, safe removal, report movement, and ticket worktree record reading/writing. Keep `--check` output untouched. Integrate lifecycle instructions into the stage skills, add setup-repo ignore script support, and update docs/tests/evals.

Why it fits:

- The #57 audit already established deterministic root, default-branch, report, and link contracts that cleanup can reuse instead of re-deriving in prose.
- One ticket worktree per ticket keeps the main checkout clean on the default branch and isolates tests and generated files.
- Explicit mutation flags make every destructive or state-changing action opt-in, testable, and reversible through git and filesystem snapshots.
- Release-supplied merged head handling removes the need for a new dependency or a remote squash-merge detector while staying safe for the current squash-merge PR flow.
- A ticket body Worktree section gives every stage a shared record without relying on unmerged plan files in the main checkout.

Tradeoffs:

- Fetching before create depends on network access and fails creation when origin is unavailable.
- Copying only declared ignored files avoids secret leakage but requires repos with local secrets to add `Worktree include:` lines.
- Running install, codegen, and typecheck on every create adds setup time but catches setup failures before edits.
- Targeted relinking replaces only worktree-bound shipped-skill symlinks instead of reusing whole-target `link --force`, avoiding external link changes at the cost of a small helper.
- Report movement adds copy/collision handling but keeps the current convention that reports live under the main checkout `docs/reports/`.
- The ticket Worktree section adds tracker writes at plan and release boundaries but gives later checks a deterministic branch/path source.

## Decisions

Human decisions, all confirmed 2026-12-24 in planning rounds:

- Fold #59 repair actions and #61 environment/link policy into #60; #62 version stamping stays separate. Human answered yes on 2026-12-24.
- Create one ticket worktree at plan start and use it through plan, spec, implement, review fixes, and validation; release and follow-up run from the main checkout. Human answered yes.
- Automatically switch the main checkout to the default branch when clean apart from exact report artifacts; stop on tracked or unrelated changes. Human answered yes.
- `release-change` removes the ticket worktree and local branch after merge, deploy, and readback succeed; `production-follow-up` cleans leftovers; never force dirty, unrelated, locked, or unmerged worktrees. Human answered yes.
- Squash-merge cleanup trusts `release-change`'s verified merge of the reviewed head plus clean and head checks instead of a local squash-merge detector. Human answered yes.
- Before removal, move exact untracked reports to main `docs/reports/`; refuse on different-content collision or unrelated dirt. Human answered yes.
- Command surface adds `--apply` and `--create <branch>` (and later `--remove <branch> --merged-head <sha>` for targeted release cleanup) while keeping `--check` read-only. Human answered yes.
- Fetch origin's default branch before create and stop on fetch failure. Human answered yes.
- Copy only gitignored files declared by literal `Worktree include:` lines; default none; skip missing; refuse absolute/escaping paths. Human answered yes.
- Run setup immediately on creation: detected package-manager install, optional `codegen`, optional `typecheck` baseline; fail on first failed command. Human answered yes.
- Keep global harness links on the main checkout; never run global `pnpm dev link` from a worktree; cleanup relinks affected global targets from main and stops removal if relink fails. Human answered yes.
- Add glossary terms `Ticket worktree` and `Worktree include` and ADR 0021. Human answered yes.

Agent decisions from repo evidence, plan checks, and reversibility:

- Path is `<worktree-root>/<branch>` with branch path segments preserved; branch validation rejects escaping names.
- Creation order validates arguments/config, resolves repo/default, fetches origin default, runs main guard, verifies root ignore, then creates; local default branch is created tracking origin when missing after fetch. `--apply` and `--remove` do not fetch.
- `--apply` repairs in deterministic order: main switch, ignore append, unlockless prune, targeted link relink, safe removals. Remaining failures stay reported and exit 1.
- `--apply` ignore append leaves a tracked `.gitignore` change in the main checkout for the developer to commit; it does not commit or push.
- Include path copy supports regular files and directories and refuses escaping symlinks; non-ignored declared paths are skipped with info.
- Package manager resolution: no `package.json` skips setup; with `package.json`, one lockfile and/or `packageManager` must resolve unambiguously; conflicts, multiple lockfiles, unknown managers, missing manager, invalid JSON, and non-string scripts fail setup. Yarn uses `--immutable` only for packageManager-declared Yarn 2+, otherwise `--frozen-lockfile`.
- Target link relinking never uses whole-target `--force`: only shipped-skill symlinks resolving into affected worktrees/root are replaced; external, missing, stale, and non-shipped entries are untouched. All seven known global targets are scanned before any removal.
- `--target` applies only to `--check`; mutation modes reject it. `--remove` removes the worktree non-force and deletes the local branch with checked `git branch -D` after verified head/clean/report/link guards; squash merges are not ancestors so safe deletion cannot work. No force worktree removal exists.
- Ticket `## Worktree` body section records Branch, Path, Status, Updated; `write-plan` writes it, `release-change` marks `removed` or `cleanup-pending`, `production-follow-up` clears pending to `removed`, and later manual-writing stages read and verify it.
- Report collision behavior: identical content counts as satisfied; different content refuses removal and leaves the worktree intact.
- Release cleanup failure is recorded and left for follow-up repair, not rolled back or forced.
- Existing project-scoped `link --project` behavior stays unchanged and manual.

## Rejected alternatives

- **Put lifecycle logic only in skill prose.** Rejected because destructive cleanup, path containment, report preservation, and squash-merge safety need tested deterministic code.
- **Use a new dependency or GitHub API to detect squash merges.** Rejected; release-change already has verified merge evidence and pinned head, so a full SHA check plus clean-tree checks is sufficient and offline.
- **Use `git branch -d` for cleanup.** Rejected because squash merges are not ancestors and safe deletion rejects them; checked `git branch -D` after verified guards is the narrow accepted exception.
- **Reuse full `pnpm dev link --force` for cleanup relinking.** Rejected because it creates target directories, adds missing links, removes stale links, and replaces unrelated external symlinks for shipped IDs. A targeted relink helper changes only worktree-bound shipped-skill symlinks.
- **Check only selected default link targets before removal.** Rejected because optional global targets could be left dangling; removal scans all seven known global targets.
- **Force-remove or auto-unlock dirty/locked worktrees.** Rejected because cleanup could delete uncommitted work or bypass an intentional lock.
- **Wait for production follow-up to close before cleanup.** Rejected for the default path because release-change already verifies the merge and deploy; leftovers remain recoverable through `--apply`.
- **Copy all ignored files automatically.** Rejected because secrets such as `.env` files should copy only when explicitly declared.
- **Run arbitrary shell setup commands from `AGENTS.md`.** Rejected for safety; package-manager install plus known scripts covers the repo conventions.
- **Create worktrees only at implement start.** Rejected because planning and spec work also change files and the main checkout should stay clean from the start.
- **Keep global links pointing into worktrees.** Rejected because removing the worktree would leave dangling harness links.

## Repo facts

- `src/core/worktree.ts` implements the read-only audit, root/default resolution, canonical path handling, porcelain parsing, status classification with exact report matching, and remediation lines. `src/core/worktree-command.ts:38` defines usage remediation, `:52` parses target lists, `:64` parses worktree args, and `:115-122` defines `usageError` event rendering. `src/cli.ts:23-24` documents worktree help and `:135-149` dispatches worktree through `runCli`.
- `src/core/link.ts:5-30` defines target names/default target paths; `src/core/link.ts:269` defines `linkSkills`, which creates target directories, adds missing shipped links, and removes stale links; `src/core/link.ts:421` defines `resolveTargetDir`; `src/core/link.ts:142,281` calls `getShippedSkills` for shipped skill IDs. Targeted relinking needs a small helper beside these functions, not `linkSkills` with force.
- `src/core/tracker/types.ts:17` defines `CommandRunner`; `src/core/tracker/command-runner.ts:8` defines `nodeCommandRunner`; `src/core/errors.ts` and `src/core/run-cli.ts` provide typed errors and boundary exit rendering.
- `package.json:12-30` defines scripts including `dev`, `build`, `lint`, `typecheck`, `typecheck:site`, `test`, `validate`, `docs:diagram`, `docs:build`, and `check`. There is no `codegen` script today; `typecheck` exists for baseline. `pnpm-lock.yaml` and `packageManager` pnpm@11.9.0 exist.
- `.gitignore:1-9` ignores build and dependency paths but has no `.worktrees/` entry. `AGENTS.md:20` states current optional-worktree operational authority; `docs/SDLC.md:178` repeats branch/worktree authority; `docs/PLAN.md:164-178` documents `worktree --check`; `README.md:49-53,138-145` documents the audit command.
- Stage skills currently mention optional worktrees only in `skills/sdlc/implement-ticket/SKILL.md:14`. `skills/sdlc/review-change/SKILL.md:17` and `skills/sdlc/verify-change/SKILL.md:18` ignore only exact `docs/reports/*.report.json` paths. `skills/sdlc/release-change/SKILL.md:24-28` owns release prerequisites and stage updates, `:57-67` owns merge, deploy, and release side effects; `skills/sdlc/production-follow-up/SKILL.md:12-27` owns follow-up and closure. `skills/bootstrap/setup-repo/SKILL.md:1-111` has no gitignore step; skill script sources live under `src/skill-scripts/` and bundles under `skills/` with `pnpm dev build`; `src/skill-scripts/bootstrap/setup-repo/init-agents.ts` and `check-github.ts` show `--root` and JSON result patterns.
- Site copy and README command assertions live in `src/core/readme.test.ts`, `src/core/docs-site.test.ts`, `src/core/worktree.test.ts`, and `src/core/worktree-command.test.ts`; site pages are `site/src/pages/reference.ts` and `site/src/pages/getting-started.ts`.
- `src/core/worktree.test.ts` and `src/core/worktree-command.test.ts` already use temporary git repos, symlinked temp paths, fake homes, exact output assertions, and read-only snapshots; these fixtures can cover create/apply/remove.
- Current evals encode optional worktrees in `evals/implement-ticket/fixtures/declared-worktree-preference.md:5-6`, `evals/implement-ticket/fixtures/default-branch-auto-branch.md:6`, and `evals/implement-ticket/fixtures/simple-bugfix.md:7`; `evals/setup-repo/scenarios.json` has no gitignore step. Update those and add lifecycle scenarios for the changed stage skills.
- Existing docs and ADRs: `docs/adr/0018-right-sized-routes-and-operational-authority.md` states optional/declared-preference worktree authority; `docs/adr/0021-automatic-ticket-worktrees.md` refines that worktree portion and leaves the rest of ADR 0018 accepted. `GLOSSARY.md` includes the two confirmed terms after `Worktree audit check`.
- Baseline on branch `feat/60-worktree-lifecycle` from `origin/main` at `08c1d75` is green: `pnpm check` exit 0 on 2026-12-24 (24 test files, 216 tests before this change).
- Discovery `docs/discoveries/2026-12-24-automatic-worktrees.md` (challenge round 2 pass/proceed, confidence 88) identifies leftover worktrees, optional worktree wording, missing ignore entry, report exemption, infrastructure link hazards, and environment setup gaps.

## Planning lenses

- **Lenses:** API. Triggers: new explicit `worktree` command actions (`--create`, `--apply`, `--remove`, `--merged-head`) in `src/cli.ts`, `src/core/worktree-command.ts`, and `src/core/worktree.ts`, plus `AGENTS.md` config syntax, ticket Worktree record, and setup/report/link behavior contracts. UI lens: None, because only copy rows change on existing docs pages with no new components, styling, or visual states. Data lens: None, because the work changes git worktree state, local config files, and report files without database schemas, migrations, stores, caches, or data pipelines.
- **Reused pieces:**
  - `src/core/worktree.ts`: reuse and extend root override parsing, default branch resolution, canonical `resolvePathWithSymlinks` containment, porcelain entry parsing, `parseStatus` exact report classification, git failure formatting, and deterministic event emission.
  - `src/core/worktree-command.ts`: reuse parser structure, target parsing for `--check`, event-to-stdout/stderr conversion, and usage-error rendering for the new modes.
  - `src/core/link.ts` (`targetNames`, `defaultTargetNames`, `resolveTargetDir`, `getShippedSkills` via `src/core/discovery.ts`): reuse global target locations and shipped skill ID scoping for targeted link inspection/relinking without whole-target force behavior.
  - `src/core/tracker/types.ts` `CommandRunner` and `src/core/tracker/command-runner.ts` `nodeCommandRunner`: reuse injected child-process execution for git, package setup, and link repair tests.
  - `src/core/errors.ts` `CliError` and `src/core/run-cli.ts`: reuse boundary behavior while keeping expected worktree failures as command events.
  - `src/skill-scripts/bootstrap/setup-repo/check-github.ts` and `init-agents.ts`: reuse `--root` parsing and JSON result conventions for the setup-repo gitignore script and tests.
- **Missing shared pieces:** None. Extend the existing worktree core/command modules, add one targeted relink helper beside `link.ts`, and extend setup-repo scripts; no new shared package, store, or contract is needed.

## Slices

### Slice 1: Guarded worktree creation and environment setup

- **Value:** a ticket can start in a fresh isolated worktree under the ignored standard root with the main checkout on the default branch and the worktree ready for validation.
- **Scope:**
  - Extend `src/core/worktree.ts` config parsing for repeatable `Worktree include:` lines and add create helpers for main checkout guard, fetch default, root verification, branch/path validation, worktree creation from `refs/remotes/origin/<default>`, include copying, package manager resolution/install/codegen/typecheck setup, and setup failure reporting.
  - Extend `src/core/worktree-command.ts` and `src/cli.ts` help/dispatch for `--create <branch>` and reject `--target` or mixed modes as usage errors while preserving `--check` output.
  - Add unit and temp-repo tests in `src/core/worktree.test.ts` and `src/core/worktree-command.test.ts` for create success, main branch auto-switch after fetch, missing local default branch creation, dirty/unrelated main stop, fetch failure stop, unignored/invalid root, missing/default override, existing branch/path, include copy/skip/invalid/escape cases, package manager resolution (no package.js, no manager, unknown manager, conflicting manager/lockfile, multiple lockfiles, yarn 1 vs berry), codegen/typecheck presence, non-string script failure, and first-failure setup behavior.
- **Behavior and failure paths:** all creation and setup paths in the behavior model above, including invocation from a subdirectory or linked worktree, canonical temp paths, missing origin HEAD, fetch failure, absolute/escaping include paths, missing include skip, non-ignored include skip, invalid branch/path, setup command failure with worktree left for inspection, and deterministic action/info/fail/remediation output with stderr usage errors.
- **Acceptance criteria:** `pnpm dev worktree --create <branch>` creates `<root>/<branch>` from fetched origin default, guards/switches a clean main checkout in the defined order, stops on dirty/unrelated main, copies declared gitignored includes, resolves one package manager or fails clearly, runs install then codegen then typecheck when present, stops on first failure with exit 1, rejects `--target` in create mode, leaves `--check` behavior unchanged, and tests prove no unintended mutations on failure paths.
- **Verification:** targeted `pnpm vitest run src/core/worktree.test.ts src/core/worktree-command.test.ts`; `pnpm check`; manual temp-repo check of `--create` and `--check`.
- **Docs updates:** `README.md`, `docs/PLAN.md`, `AGENTS.md`, `site/src/pages/reference.ts`, `site/src/pages/getting-started.ts` for `--create`, include config, setup behavior, and main guard; update `src/core/readme.test.ts` and `src/core/docs-site.test.ts`.
- **Depends on:** approved plan and spec; existing #57 worktree audit core.
- **Rollback or stop:** revert the new create flags/helpers/tests/docs; no existing audit behavior or data changes. Stop if setup detection needs arbitrary commands, network beyond origin fetch, or root override rules conflict with audit.

### Slice 2: Safe repair, targeted relink, and verified removal

- **Value:** worktree drift can be repaired and released ticket worktrees can be removed safely with report and global link preservation across every known target.
- **Scope:**
  - Add a small targeted link helper beside `src/core/link.ts` that finds shipped-skill symlinks into worktrees/root and replaces only those entries with main-checkout links; add tests preserving external, missing, stale, and non-shipped entries.
  - Extend `src/core/worktree.ts` and command parser for `--apply` and `--remove <branch> --merged-head <sha>`: main switch/ignore append, prune unlocked stale metadata, targeted global relink across all known targets, report movement/collision checks, ancestor-merged cleanup, verified squash-head removal, non-force worktree removal, checked `git branch -D` branch deletion, and failure reporting.
  - Add temp-repo and fake-runner tests for ignore append, clean main switch without fetch, missing default refs failure, ignored dirty/locked/unmerged/outside-root refusals, unlocked prune, locked prune refusal, targeted link relink success/failure and external symlink preservation, non-selected global target links, report movement, same/different collision, head mismatch, wrong branch, unlocked requirement, non-force removal, checked branch deletion, idempotent re-run, preview/blocker outputs, and exit codes.
  - Update `--check` shared code only where needed without changing its output contract; verify `--check` preview identifies apply/remove candidates and blockers.
- **Behavior and failure paths:** all apply, remove, preview, and targeted link paths in the behavior model, including partial failure leaving worktree/branch intact, relink failure blocking removal, report collision refusal, removal failure after copy, stale prunable metadata, and forced branch deletion only after verified guards.
- **Acceptance criteria:** `--apply` repairs safe drift and exits 0 only when no failures remain; `--apply` prints planned actions before applying and remaining blockers; `--remove <branch> --merged-head <sha>` removes only the matching clean unlocked worktree and local branch, preserves exact reports and relinks only worktree-bound shipped-skill symlinks across all known global targets first, refuses every unsafe case without data loss, rejects `--target` in mutation modes, and all existing `--check` tests still pass unchanged.
- **Verification:** targeted `pnpm vitest run src/core/worktree.test.ts src/core/worktree-command.test.ts src/core/link-check.test.ts`; `pnpm check`; manual temp-repo check of apply/remove refusal and success paths and `--check` preview.
- **Docs updates:** `README.md`, `docs/PLAN.md`, `AGENTS.md`, `site/src/pages/reference.ts`, `site/src/pages/getting-started.ts` for `--apply`, `--remove`, cleanup safety, report movement, targeted relinking, and preview behavior; update README/site tests.
- **Depends on:** Slice 1 shared config/root/create helpers.
- **Rollback or stop:** revert apply/remove modes, targeted link helper, tests, and docs; no changes to existing `--check`. Stop if squash-merge safety needs external API, force worktree removal, or wider link replacement.

### Slice 3: Stage lifecycle integration, setup-repo support, and full docs/evals

- **Value:** every ticket uses the automatic worktree lifecycle end to end, new repos ignore the root, and cleanup is owned by release with follow-up fallback.
- **Scope:**
  - Update `skills/sdlc/write-plan/SKILL.md` to create/enter the ticket worktree at plan start, write the ticket `## Worktree` section (Branch, Path, Status active, Updated), record branch/path in the plan Ticket section, and run planning/checks there; update `write-spec`, `implement-ticket`, `review-change`, and `verify-change` to read and verify the ticket Worktree record, operate in the existing ticket worktree, and stop with remediation when missing/malformed/stale/wrong.
  - Update `release-change` to run from main, read the Worktree record, call `--remove <branch> --merged-head <reviewed-sha>` after verified release/readback, set Status `removed` or `cleanup-pending`, and record cleanup outcome; update `production-follow-up` to retry cleanup via `--apply`/`--remove` for `cleanup-pending`, mark `removed` before closing, and skip missing/removed records cleanly.
  - Add setup-repo gitignore support (script source, committed bundle, JSON result, tests) and update `skills/bootstrap/setup-repo/SKILL.md`; add `/.worktrees/` to this repo `.gitignore`.
  - Update `AGENTS.md`, `docs/SDLC.md`, `docs/agents/release.md`, `README.md`, `docs/PLAN.md`, and site docs to reflect automatic ticket worktrees, never-global-link-from-worktree rule, cleanup ownership, setup-repo behavior, and ticket Worktree record.
  - Update evals and fixtures: `evals/implement-ticket/fixtures/declared-worktree-preference.md`, `default-branch-auto-branch.md`, and `simple-bugfix.md`; `evals/implement-ticket/scenarios.json`; `evals/write-plan/scenarios.json`; `evals/write-spec/scenarios.json`; `evals/review-change/scenarios.json`; `evals/verify-change/scenarios.json`; `evals/release-change/scenarios.json`; `evals/production-follow-up/scenarios.json`; and `evals/setup-repo/scenarios.json` with a gitignore step/rubric case; refresh generated bundles and catalog/site docs as required.
- **Behavior and failure paths:** plan creates worktree or stops; spec/implement/review/validate stop when Worktree record is missing/malformed/stale or checkout is wrong; release cleanup failure sets cleanup-pending and is recorded and deferred to follow-up; follow-up retry updates removed; setup-repo missing `.gitignore` or declared root appends once/idempotently; direct/manual worktree commands remain usable.
- **Acceptance criteria:** stage skill docs and evals describe and exercise the new lifecycle including the named fixtures; setup-repo script adds the ignore entry idempotently and reports JSON; this repo ignores `.worktrees/`; docs and site copy match commands, record fields, and policy; updated evals/scenarios and `pnpm check` plus generated bundle freshness pass.
- **Verification:** targeted skill doc/eval tests and `pnpm dev build`; `pnpm check`; grep for stale optional-worktree and global-link wording; site docs assertions; run affected eval scenario validation.
- **Docs updates:** all files listed in scope, including `docs/adr/0021-automatic-ticket-worktrees.md` and `GLOSSARY.md` already written.
- **Depends on:** Slice 1 and Slice 2 commands and shared services.
- **Rollback or stop:** revert skill/doc/eval/setup-repo changes and generated bundles; commands from prior slices remain usable. Stop if a stage requires different ownership, if setup-repo needs unconfirmed user config changes, or if eval/docs assertions conflict with repository rules.

## Risks and stop points

- Cleanup can delete uncommitted work if guards are wrong; tests must cover dirty tracked, unrelated untracked, locked, unmerged, report-only, and collision cases, and worktree removal must stay non-force.
- Checked `git branch -D` is a forced local branch deletion; it is allowed only after verified merged-head, clean-tree, report, and link checks, and tests must prove it is never called when any guard fails.
- Auto-switching the main checkout can move a user's checkout; guard must require clean status apart from exact report artifacts and stop on any tracked or unrelated change. Fetch must precede guard/local default creation so missing refs cannot deadlock creation.
- Inline ignore editing can truncate `.gitignore` or leave partial changes; read, validate, then write atomically or fail without modification, and test preservation of existing lines.
- Fetching origin can fail offline or change remote refs; stop before creating anything on fetch failure and record remediation.
- Package setup runs arbitrary package scripts by design in the target repo; tests must inject/fake commands, must cover ambiguous/missing/conflicting managers and Yarn 1 versus Berry install flags, and must never parse arbitrary AGENTS shell lines.
- Include copying can leak or overwrite files; copy only declared gitignored paths, enforce containment, skip missing/non-ignored paths, and reject escaping symlinks.
- Targeted relinking can break global links or touch external symlinks; only replace shipped-skill symlinks resolving into affected worktrees/root, scan all known targets before removal, stop removal on relink failure, and test preservation of external/missing/stale/non-shipped entries.
- Report movement can overwrite a newer report; refuse different-content collisions and preserve identical-content handling.
- Path containment and symlink resolution can regress; reuse #57 canonical tests and add include/removal/link cases including temp symlink paths.
- Ticket Worktree record can be stale or point outside the expected root; all reading stages must verify canonical path and branch and stop with remediation on mismatch.
- `--check` output and read-only snapshots are a compatibility contract; shared refactors must keep existing exact tests passing and provide the preview of removal candidates/blockers.
- Squash merges are not ancestors; `--remove` must require full matching merged head and clean tree, and `--apply` must never remove unmerged worktrees.
- Docs, site tests, eval fixtures/scenarios, and generated setup-repo bundles can drift; update them in the same slices and run `pnpm check` plus generated freshness.
- Stop before implementation if cleanup needs force worktree removal, a new external dependency, remote API merge lookup, whole-target link force, or arbitrary setup commands; those exceed confirmed decisions.

## Open questions

None. All planning rounds were answered yes on 2026-12-24; remaining implementation formatting details belong in the spec.
