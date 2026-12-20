---
title: Installed skill link freshness and harness discovery checks
status: active
date: 2026-12-19
---

# Installed skill link freshness and harness discovery checks

## Selected discovery

`docs/discoveries/2026-12-19-next-unit-after-idea-inbox.md`, candidate 1: Installed skill link freshness and harness discovery checks. H1 selected this candidate on 2026-12-19. A fresh discovery challenge passed in round 1 at `docs/reports/challenge-artifact-discovery-2026-12-19-next-unit-after-idea-inbox-round-1.report.json`, and the brief challenge passed in round 2 at `docs/reports/challenge-artifact-brief-2026-12-19-link-freshness-and-harness-checks-round-2.report.json`.

## Problem and current state

Today the library installs shipped skills by symlinking one directory per skill ID into the default harness directories `~/.claude/skills` and `~/.agents/skills`, plus optional native or project-local targets when someone runs `pnpm dev link`. The link command creates missing symlinks, updates mismatched repo-owned symlinks, and prunes repo-owned stale links. It only acts when a human runs it, has no check-only mode, and nothing in `pnpm check` compares installed target directories with the shipped skill set.

After the idea-inbox slice shipped, both default target directories on this machine still hold only the 14 symlinks created before that merge and have no `idea-inbox` link. This OpenCode session's available skill list omitted `idea-inbox`, even though the repository lists it as a model-invoked shipped skill. The newest workflow is therefore invisible in this session until the user remembers to rerun `pnpm dev link` and start a new session.

There is also no recorded proof for the second half of the problem. `docs/RISKS.md` R16 says harness discovery through symlinks is assumed rather than tested in real harnesses. The repo has temp-home link tests, but no installed-target freshness check, no documented harness matrix, and no fresh-session trigger smoke check. This affects the maintainer after every new skill or pull, agents who rely on the skills in each harness, and future verification that trigger or invocation changes actually work.

## Verified evidence

- `skills/sdlc/idea-inbox/SKILL.md:1-7` and `pnpm dev list --markdown` on 2026-12-19: `idea-inbox` is a shipped skill in `skills/sdlc/idea-inbox/` and is listed as model-invoked.
- `pnpm check` on 2026-12-19: lint, typecheck, 60 Vitest tests, the ESLint rule test, build of four skill script bundles, validation of 15 skills, and generated-bundle freshness all passed on `main` at `9e2bad2`; `pnpm dev validate` reported 15 skills, 0 drafts, and 0 deprecated.
- `ls -la ~/.agents/skills ~/.claude/skills` on 2026-12-19: each default target contains 14 repo-owned symlinks dated 17:45 on 2026-12-19, all pointing under `/Users/chris/Code/Personal/skills/skills/`, and neither contains `idea-inbox`; `~/.claude/skills` also contains non-repo entries `.trash`, `seo`, `slack`, and `synced`.
- OpenCode session observation on 2026-12-19: the available skill list exposed previously linked model-invoked skills such as `discover`, `document`, `implement-ticket`, and `verify-change`, but omitted the newly shipped `idea-inbox`.
- `src/cli.ts:16-32`: the CLI help lists only `validate`, `build`, `list`, and `link` commands, and `link` options cover only `--target`, `--all-targets`, `--project`, and `--force`; there is no check, diff, or dry-run option.
- `src/cli.ts:156-185`: `link` always calls `linkSkills` to mutate targets, prints linked, updated, unchanged, and removed counts, and exits 1 only for collisions or errors.
- `src/core/link.ts:67-221`: `linkSkills` creates target directories, prunes repo-owned symlinks whose IDs are no longer shipped, creates missing skill symlinks, and replaces mismatched repo-owned symlinks; it exposes no read-only inspection result separate from the repair path.
- `src/core/link.ts:5-40` and `src/core/link.ts:223-233`: target resolution covers seven global target names and seven project-local names, defaults to `claude` and `agents`, and maps each name to its harness directory under the home or project root.
- `src/core/link.test.ts:58-124`: tests cover linking promoted skills only, pruning a stale repo-owned link, and a second run leaving links unchanged using temp home, project, and repo directories.
- `src/core/link.test.ts:126-191`: tests cover collisions with a real directory, refusing to overwrite an external path, project scope, and `--force` replacing an external symlink.
- `docs/adr/0005-symlink-install-targets.md:12-17`: accepted behavior is one symlink per shipped skill ID, default `claude` and `agents` targets, optional native targets, project-local equivalents, replacement and pruning rules, collision reporting, and a v0 symlink-only install.
- `docs/adr/0005-symlink-install-targets.md:21-24`: accepted consequences include one linked entry per skill per target, optional native directories to avoid duplicate sources, broken links after checkout moves that `link` detects, and public distribution handled later.
- `docs/RISKS.md:24`: R16 remains open with mitigation to smoke-test one skill in each harness before claiming support, record tested versions and notes, and fall back to copy installs if a harness does not follow symlinks.
- `docs/RISKS.md:9,11-12`: R1 mitigation names a smoke test that links into a temp home and asserts only promoted skill IDs exist; R3 covers ID collisions from other sources; R4 covers broken symlinks after rename, deletion, or repo move.
- `TODO.md:127` and `TODO.md:41`: the harness discovery smoke test for OpenCode, Claude Code, Codex, and one compatibility harness is still open, and accepted decision 5 records the v0 symlink targets.
- `README.md:52` and `AGENTS.md:20-27`: user docs describe default and optional link targets, and repo commands list `pnpm dev link`; `package.json:12-25` shows `pnpm check` runs lint, typecheck, tests, build, validate, and generated freshness, with no link freshness check.
- `docs/PLAN.md:170-171,234-250`: intended link behavior is documented, default targets are said to cover Claude Code, Codex, OpenCode, Cursor, Copilot, and Gemini CLI through alias directories, optional native targets avoid duplicates, and cross-harness compatibility notes cover user-invoked versus model-invoked behavior and per-harness metadata.
- `docs/PLAN.md:246-250` and `AGENTS.md:47-54`: portable skill instructions, `disable-model-invocation` behavior, per-skill metadata for Codex only when wired, and repo validation rules constrain any harness claims and tooling changes.
- Local CLI observation on 2026-12-19: `claude` 2.1.326, `opencode` v2.6.5, `copilot` 1.0.129, and `gemini` 0.42.0 are installed; `codex` and `cursor` are missing; `~/.codex`, `~/.cursor`, and `~/.config/opencode/skills` are absent.
- `docs/discoveries/2026-12-19-next-unit-after-idea-inbox.md` pattern matching section, with external raw READMEs accessed 2026-12-19: `vercel-labs/skills` has a `check` command and content-hash lockfile; `obra/superpowers` documents fresh-session trigger verification and transcript diagnostics; `mattpocock/skills` documents an explicit user-invoked versus model-invoked split and exact-commit install; `anthropics/skills` publishes a spec and template.

## Callers, dependencies, and prior art

The primary caller is the maintainer running `pnpm dev link` after pulling a new skill or checkout, and the harnesses that scan `~/.claude/skills` and `~/.agents/skills` when a session starts. The CLI entry is `src/cli.ts:156-185`; the core implementation and report types are in `src/core/link.ts:42-65,67-233`; shipped skills come from `getShippedSkills` imported at `src/core/link.ts:3,79`; and target paths are resolved by `resolveTargetDir` at `src/core/link.ts:223-233`.

Tests live beside the core in `src/core/link.test.ts` and use temp directories with `@effect/vitest`. `src/core/list.ts:16-61` already derives invocation from frontmatter in `listSkills` and formats a catalog in `renderListMarkdown`, and `pnpm dev validate` enforces the shipped skill tree, so the missing piece is not skill discovery on disk but installed target freshness and real harness verification.

Repo prior art covers repair and safety: `docs/adr/0005-symlink-install-targets.md:12-17`, `docs/PLAN.md:170-171`, and `src/core/link.test.ts` cover symlink creation, pruning, collisions, project scope, and force replacement. `src/core/link.test.ts:59-124` already covers R1's temp-home smoke test by asserting promoted-only linking and pruning. The missing proof is R16's real-harness smoke test, also tracked at `TODO.md:127`. There is no check-only CLI mode, no installed freshness check, no recorded harness version matrix, and no session or trigger diagnostic skill in this repo.

External prior art from the discovery pattern matching shows two useful patterns: an installed-state `check` command compared with recorded hashes in `vercel-labs/skills`, and fresh-session trigger verification plus transcript-based diagnosis in `obra/superpowers`. This brief does not import a lockfile or copy-install system; R17 keeps the first slice thin and the accepted ADR 0005 path remains symlink-only.

## Constraints and accepted decisions

- ADR 0005 keeps v0 symlink-only, one symlink per shipped skill ID, default `claude` and `agents` targets, optional native targets, project-local links, repo-owned link replacement and pruning, refusal to overwrite unrelated paths without force, and collision reporting (`docs/adr/0005-symlink-install-targets.md:12-17`).
- `link` reads only `skills/` and never installs `drafts/` or `deprecated/`; shipped and draft boundaries remain enforced by tooling (`docs/PLAN.md:94,170`, `AGENTS.md:49-50`).
- The CLI is one private root package with Effect command handlers over typed core modules; repo root and home directory are injected for tests (`docs/PLAN.md:204-218`, `docs/adr/0004-single-package-effect-cli.md`).
- TypeScript code follows the mandatory Effect guardrails: typed errors, Effect services instead of raw Node fs in application code, Effect Schema decoding, `Console`, no Promise escape hatches, no type assertions, and tests with `@effect/vitest` (`AGENTS.md:31-43,47`).
- `pnpm check` is the required quality gate and CI command; changes must keep generators fresh and `main` green through a short-lived branch and PR (`AGENTS.md:20-29,54`, `package.json:25`).
- Skill IDs stay lowercase kebab-case and global per harness; `link` reports collisions from other sources and does not namespace IDs unless collisions become common (`AGENTS.md:50`, `docs/PLAN.md:250`).
- R17 keeps slices thin and defers unused adapters, eval runners, and abstractions until a real need appears (`docs/RISKS.md:25`, `TODO.md:129`).
- R16 mitigation is to smoke-test one skill in each harness before claiming support, record tested versions and harness notes, and fall back to copy installs if symlinks do not work (`docs/RISKS.md:24`).
- Repo prose, comments, and instructions must not use em dashes (`AGENTS.md:53`).

## Unknowns and unverified claims

- Real discovery and model-trigger behavior in Claude Code, Copilot, Gemini CLI, OpenCode, Codex, and Cursor is unverified beyond the observed OpenCode session and symlink presence. This brief attributes the missing `idea-inbox` exposure to the missing link, but has not yet tested the trigger behavior of an individual model-invoked skill in a fresh session.
- Whether `disable-model-invocation: true` behaves identically across active harnesses is unverified. Codex uses `agents/openai.yaml` metadata per `docs/PLAN.md:248`, which is not wired in this repo.
- Codex and Cursor CLIs are absent, along with `~/.codex`, `~/.cursor`, and `~/.config/opencode/skills`. Verifying those paths requires installing or authenticating them or recording them as unavailable.
- Per-harness auth, invocation flags, model cost, and runtime for trigger smoke checks are unmeasured. Whether one sample skill per harness is sufficient evidence is undecided.
- Whether the freshness check should be a `link --check`-style option, a separate CLI subcommand, or a repo script is undecided. Whether it belongs in local workflows only or also in `pnpm check` is undecided because CI homes do not contain installed links.
- User intent on how much model-backed trigger testing to fund now is unverified. The deterministic freshness check can ship independently from paid trigger runs.
- Local symlink and CLI state is a 2026-12-19 snapshot and may change after running `pnpm dev link` or installing other harness tools.

## Current-state doc updates

`None`. Existing docs accurately describe the selected candidate's current state: `README.md:52` and `docs/PLAN.md:170-171` describe current link commands and targets, ADR 0005 records accepted symlink behavior, R16 remains genuinely open, and `TODO.md:127` still tracks the uncompleted harness smoke test. `docs/RISKS.md:9` R1 names a temp-home smoke test that now exists at `src/core/link.test.ts:59-124`; the row remains open as a risk with other leak paths, so this brief leaves it unchanged and treats only R16's real-harness proof as missing. No cited non-durable claim about link freshness or harness checks is false for the selected candidate.

The stale `TODO.md:9` status line and `docs/SDLC.md` stage table rows recorded in the discovery belong to unselected candidate 2. They are not edited here so this brief stays scoped to the selected candidate and does not preempt the separate update-knowledge focus.

## Durable changes (H5)

`None`. This brief proposes freshness and harness verification work within the accepted v0 symlink design. It does not change the accepted target list, default directories, one-symlink-per-ID rule, symlink-only v0 install, single-package CLI architecture, or user-invoked versus model-invoked conventions. If spec or plan work later changes supported harness claims, distribution install mode, or default targets in a way that supersedes ADR 0005 or ADR 0004, that change must route through H5 and a new or superseding ADR first.

## Open questions

None blocking the brief. `write-spec` should settle with the user: whether the first slice is check-only link freshness alone or also includes harness discovery and trigger smoke checks; which harnesses to verify now given available tools; whether the freshness check belongs in `pnpm check`, a local command, or both; how trigger checks authenticate and what cost is acceptable; and whether refreshing local links and installing `idea-inbox` is part of the rollout.
