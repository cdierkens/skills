---
title: Direct skill installation through the skills CLI
status: active
date: 2026-12-21
---

# Direct skill installation through the skills CLI

## Ticket

GitHub issue [#38](https://github.com/cdierkens/skills/issues/38), "docs: document direct skill installation through the skills CLI". Problem: README and the public docs site only show cloning this repository, installing dependencies, and linking skills with `pnpm dev link`, so a reader who wants the skills must clone and configure the repo. Intended outcome: a reader can install the library without cloning or running pnpm using `npx skills add cdierkens/skills`, with clear guidance for target agent, project versus global scope, copy fallback, update/check/remove behavior, lockfile and commit pinning, and Node/npx plus network prerequisites; `pnpm dev link` remains the contributor and local development path; docs state honestly that the repo is not listed in `skills.sh` search yet.

Discovery and ticket inputs:

- Discovery: `docs/discoveries/2026-12-21-skill-installation.md` (status `active`, candidate 1 selected).
- Discovery report: `docs/reports/discover-2026-12-21-skill-installation.report.json` (`pass` / `proceed`, confidence 90, no missing audits).
- Challenge report: `docs/reports/challenge-artifact-discovery-2026-12-21-skill-installation-round-3.report.json` (`pass` / `proceed`, confidence 90).

Done criteria from the ticket: document `npx skills add cdierkens/skills` in README and docs site installation content with target agent, project/global scope, `--copy` fallback, update/check/remove, lockfile/commit pinning, and Node/npx/network prerequisites; state honestly that `skills.sh` search does not list the repo; note telemetry opt-outs (`DISABLE_TELEMETRY=1` or `DO_NOT_TRACK=1`); keep `pnpm dev link` and contributor instructions intact; do not add a package publish, plugin manifest, release tags, or a new copy-install command; record a manual smoke validation with tested CLI version and scope; update tests; `pnpm check` passes and no unsupported harness claims go beyond R16.

## Scope and non-goals

In scope:

- README installation flow for consumers, with the direct `skills` CLI path first and the existing clone plus `pnpm dev link` contributor path preserved.
- Public docs site installation content: Getting started, Home card/metadata, Reference commands, and FAQ installation/harness note, plus docs-site tests and README tests.
- Current-state docs (`docs/PLAN.md` distribution table and `TODO.md` public install-path item) updated to reflect the chosen direct install path.
- A dated manual validation record under `docs/reports/` with CLI version, commands, outputs, temp-environment setup, and scope limits.
- Existing release contract `docs/agents/release.md` handles merge and live docs deployment after explicit release approval; post-deploy verification checks the live pages.

Non-goals:

- Publishing an npm package, OpenCode plugin, native Claude/Codex/Copilot plugin manifest, or release tags/versioning (discovery candidates 2, 3, and 5 remain follow-ups).
- Adding first-party copy/snapshot install command or changing `pnpm dev link` behavior (candidate 4 and ADR 0005 remain intact).
- Submitting the repository to `skills.sh` search or claiming it is listed.
- Changing shipped skills, frontmatter, generated catalog data, runtime dependencies, package scripts, or CI workflows.
- Running network-dependent `npx skills` commands in `pnpm check` or CI; validation is manual in temporary directories with a temporary HOME.
- Verifying harness discovery or triggers beyond the existing OpenCode smoke-test scope (R16 remains open for other harnesses).
- Changing `dierkens.dev` or deploying before explicit release approval.

## Behavior and systems model

Actors and jobs:

- **Consumer:** installs the library into a project or machine without cloning this repo. They run the community `skills` CLI via npx, choose project or global scope, choose detected or explicit agents, choose all skills or a subset, optionally copy instead of link, and later list, check, update, or remove installed skills.
- **Contributor:** clones this repo, runs `pnpm install`, links local development skills with `pnpm dev link`, verifies with `pnpm dev link --check` and `pnpm dev validate`, and contributes changes through the established workflow.
- **Docs reader/agent:** reads README and the static docs site pages; tests and the build enforce that installed docs content appears in generated HTML.

Inputs, states, and outputs:

- Source of truth remains `skills/**/SKILL.md` with 15 shipped skills; `drafts/` and `deprecated/` remain outside install paths.
- `npx skills add cdierkens/skills` runs the third-party `skills` CLI (tested version 1.12.1) using Node/npx and network access. Project scope (default) writes selected skills into the target agent's directory: `-a opencode` creates `./.agents/skills/<id>/`, `-a claude-code` creates `./.claude/skills/<id>/`, and combined targets create canonical `.agents/skills/<id>/` copies plus agent-specific symlinks; the project lock is `./skills-lock.json`. Global scope (`-g`) uses matching home directories (`~/.agents/skills/<id>` for OpenCode, `~/.claude/skills/<id>` for Claude Code) and the matching global lock. Other agent IDs follow the CLI's supported-agent table and use their own directories; this repo only smoke-tests OpenCode. The CLI reports the resolved agent target and installation summary.
- Flags documented to readers: `-g`/`--global` for machine-wide install, `-a <agent>` for an explicit target (for example `-a opencode`, the only harness smoke-tested in this repo), `--skill <name>` or `--skill '*'` for a subset or all shipped skills, `--list` to preview skills without installing, and `--copy` for copied files instead of links where supported. The CLI defaults to linking/canonical placement for supported agents; `--copy` is the fallback for environments where linking does not work.
- Lifecycle commands: `npx skills list` shows installed skills and status; `npx skills check` checks for updates or local changes; `npx skills update` updates installed skills; `npx skills remove <skill>` (or interactive selection) removes installed skills. Project scope tracks `skills-lock.json`; global scope tracks the CLI's global lock.
- Current-state doc edits: update `docs/PLAN.md` distribution table to record the documented direct `npx skills add cdierkens/skills` path. Replace `TODO.md:154` with a checked item for the direct skills CLI install path and a remaining open item covering native Claude plugin manifest or OpenCode catalog decisions, so the other distribution candidates stay visible.
- Telemetry: the `skills` CLI sends anonymous usage telemetry by default; `DISABLE_TELEMETRY=1` or `DO_NOT_TRACK=1` opts out.
- Directory listing: as of 2026-12-21 `npx skills find cdierkens` returns no results and `https://skills.sh/cdierkens/skills` returns 404. Direct GitHub installation works independently of search listing.

Failure and recovery paths:

- Missing Node/npx or network access: docs state both prerequisites and keep clone plus local link as the offline/contributor alternative; validation stops blocked rather than claiming success.
- Wrong agent or scope: docs explain `-a <agent>` and `-g`/default project scope; validation runs in temporary directories and temporary HOME so no real harness directories change.
- `--copy` fallback: docs explain when to use it; validation exercises copy mode and checks copied skill files plus lockfile.
- CLI command drift: README uses the standard `npx skills add cdierkens/skills` form; the validation record pins tested version 1.12.1 and scope. If the CLI fails during implementation, stop and report the mismatch instead of documenting unverified behavior.
- Stale search-listing claim: docs include a dated status note; re-check listing status before merge and update the note if it changes.
- Docs drift: README and built docs-site HTML are covered by static tests and `pnpm check`; stale clone-only copy or missing flags fails those tests.
- Live site persistence: merged docs changes only reach `https://skills.dierkens.dev` through the existing release contract deploy step; release approval and Cloudflare credentials remain required, and a failed deploy leaves the live site on the prior revision until corrected.

## Approach and tradeoffs

Use the existing standard `skills/**/SKILL.md` layout and the ecosystem `skills` CLI as the direct consumer installer instead of building a new first-party installer or plugin manifest. The CLI already discovers all 15 shipped skills (and excludes the 4 deprecated skills) and installs with a lockfile pinned to the repo commit. The change is documentation-first: update README and the four relevant docs-site surfaces with copyable commands, scope/agent/skill choices, lifecycle commands, telemetry, and honest listing status; keep clone plus `pnpm dev link` as the contributor path; add static tests for the new content and a manual validation record for actual CLI behavior. This keeps the change small, reversible, and aligned with discovery candidate 1 while preserving ADR 0005's local symlink architecture.

Tradeoffs:

- The documented install depends on a third-party CLI version and its own conventions (project default scope, lockfile layout, telemetry default, agent detection). Mitigate with exact commands, tested-version validation record, explicit opt-outs, and no network dependency in CI.
- Project-first ordering follows the CLI default and proves a shareable project lockfile; it differs from the existing global `pnpm dev link` behavior, so the global `-g` command is documented immediately next to it.
- Reusing the existing `skills` CLI avoids new package/plugin/release work but will need re-validation as the CLI evolves; the manual record states the tested version and other candidates remain separately ranked.
- Updating site pages and README steps across multiple files overlaps with ticket #37, whose branch merged to `origin/main` through PR #39 at `1c64437016e139cb85cdcab515b33fbcfd964127`. That PR merge is the implementation prerequisite; rebase this branch on `1c64437` and preserve both changes, including #37's `pageDescription` metadata updates and this plan's installation metadata, and stop only if the PR #39 merge is missing from `origin/main` or conflicts cannot be resolved cleanly. Issue #37's tracker state does not block this branch.

## Decisions

Human-confirmed in planning grilling round 1:

- Primary install ordering: lead with project-scoped `npx skills add cdierkens/skills` (CLI default; writes into the selected or detected agent directory, for example `./.agents/skills` for `-a opencode`, plus `./skills-lock.json`) and document `npx skills add -g cdierkens/skills` next for machine-wide installs matching `pnpm dev link`. Reason: matches CLI default while preserving the existing global behavior.
- Documentation structure and scope: split README Quickstart and site Getting Started into "Install for use" (direct CLI) first and "Local development" second; update Home card/metadata, Reference commands, and FAQ installation/harness note for consistency. Reason: consumers and contributors have different jobs.
- Main examples: cover all 15 shipped skills for the chosen or detected agent, matching `pnpm dev link`, with `--skill <name>` for subsets, `--list` for preview, and `--copy` as the copy fallback. Reason: parity with the current install surface and discoverable narrower options.

Agent decisions recorded for visibility:

- Use the two `skills` CLI telemetry opt-out environment variables named in the ticket (`DISABLE_TELEMETRY=1` or `DO_NOT_TRACK=1`) in a short note; no telemetry claim without tested CLI behavior.
- Use unpinned `npx skills add ...` examples in docs and record the tested CLI version (1.12.1) and scope in `docs/reports/manual-validation-skills-cli-install.md`; do not pin docs to a stale version.
- State listing status as a dated observation (not listed in `skills.sh` search as of 2026-12-21) and do not claim directory listing; directory submission is not part of this ticket.
- Add no new ADR and no glossary terms for this ticket; the chosen path fits existing ADR 0005 and the `docs/PLAN.md` distribution table, and the only product decisions are documented in this plan and ticket.
- Keep `skills` CLI network commands out of `pnpm check`; add deterministic README and built-HTML assertions in `src/core/readme.test.ts` and `src/core/docs-site.test.ts`.
- Release uses existing `docs/agents/release.md`: merge and deploy `https://skills.dierkens.dev` only after explicit release approval, then verify live pages.

## Rejected alternatives

- **Native plugin marketplace metadata now:** deferred to discovery candidate 2; adds manifest generation and harness schema unknowns beyond a docs-first ticket.
- **Publish npm package or OpenCode plugin now:** deferred to candidate 3; creates naming, publishing, versioning, and plugin API surface not needed for the first direct install path.
- **First-party copy/snapshot install mode:** deferred to candidate 4; the third-party CLI already provides `--copy`, and local `pnpm dev link` is tested and working.
- **Release tags and versioned releases now:** deferred to candidate 5; the `skills-lock.json` records the source commit for now, and version granularity depends on a later package/plugin channel.
- **Replace or remove clone plus `pnpm dev link`:** rejected because contributors need local links and `pnpm dev link --check`; direct install is a consumer path, not a replacement for local development tooling.
- **Run `npx skills` in CI:** rejected because it needs network and third-party state and would make `pnpm check` flaky; static docs assertions plus manual validation cover the boundary.
- **Pin public README examples to `skills@1.12.1`:** rejected as stale-prone; version is recorded in the validation report while the public command follows the ecosystem installer's normal invocation.

## Repo facts

- `README.md` is 167 lines. It currently has Prerequisites at lines 9-14, clone Quickstart at 16-29, generated Skills catalog at 31-55, Install targets at 75-91, Layout at 93-105, Commands at 107-124, Documentation map at 126-135, and deployment sections at 137-166. It contains no `npx skills` or direct-install instructions.
- `site/src/pages/getting-started.ts` is 112 lines and currently starts with "Go from a fresh clone to verified local skill links in a few commands." Its sections are Prerequisites, Clone and install, Link and check, Targets and options, Project scope, and Success check. It has no direct-install content.
- `site/src/pages/home.ts:14-36` has the card "Check prerequisites, clone the repo, install, link, and verify your local setup."; `site/src/app.ts:28` describes Getting started as "Prerequisites, quickstart commands, harness targets, project scope, and success checks for Chris's Skills."; `site/src/pages/reference.ts` has the CLI command table; `site/src/pages/faq.ts` has the harness compatibility answer at lines 38-40 and link freshness/collision/troubleshooting entries.
- `src/core/readme.test.ts` has static assertions for README positioning/prerequisites, clone quickstart, generated catalog, SDLC summary, install target flags, OpenCode smoke test, deployment wording, and license. `src/core/docs-site.test.ts` builds the site and checks Getting Started prerequisites/commands/targets/project scope/success checks, Home links/metadata, Reference commands, FAQ harness/compatibility content, and generated catalog counts; it currently asserts only clone/pnpm commands.
- `docs/PLAN.md:238-250` has the distribution table: symlinks are v0 default (line 242), `skills.sh` style install requires standard `SKILL.md` folders and is listed as "No extra work now" (line 245), and Claude Code plugin/OpenCode catalog paths are deferred. `TODO.md:154` keeps "Decide and add public install path (skills.sh, Claude plugin manifest, OpenCode catalog, or clone + CLI)" open; lines 81, 114, and 155 track vendoring, upstream vendor, and release/tag work separately.
- ADR 0005 records the accepted symlink target behavior and says public consumers need a later distribution path such as a plugin, catalog, or `skills.sh` entry. `docs/agents/release.md` sets release action deploy docs site plus merge approved changes to main, deploy command `pnpm exec alchemy deploy --stage prod`, post-release checks, and a one-business-day follow-up window.
- Discovery evidence on 2026-12-21: `skills@1.12.1` `add cdierkens/skills --list` found all 15 shipped skills, matching `pnpm dev list --json`; a temporary project with temporary HOME and `npx skills add cdierkens/skills --skill limited-comments -a opencode --copy -y` exited 0 and wrote `.agents/skills/limited-comments/SKILL.md` plus `skills-lock.json` version 2 pinned to commit `0731e91eac7fdd0bf8e94fb8c283737eb88a9c66`. Additional planning experiments on 2026-12-21: project `-a opencode -y` installed all 15 skills under `./.agents/skills`; `-g -a opencode --copy -y` installed all 15 under `~/.agents/skills` with global lock; `-a claude-code --copy -y` wrote `./.claude/skills/limited-comments` and global `-g` wrote `~/.claude/skills/limited-comments`; `list`, `check`, `update -y`, and `remove limited-comments -y` exited 0 in a temp project; `add --list` and temp runs used one skill and one target for the original smoke, and deprecated skills were excluded. `npx skills find cdierkens` returned no results and `https://skills.sh/cdierkens/skills` returned HTTP 404.
- `pnpm check` baseline at this planning branch passes: 21 Vitest files / 165 tests, ESLint rule test, CLI/skill build of 6 bundles, validation of 15 skills (0 drafts, 4 deprecated), catalog freshness, and generated freshness.
- Concurrent ticket #37 branch (`feat/skills-website-match`) modified README, `docs/PLAN.md`, `site/src/app.ts` (`pageDescription` metadata including Faq, Home, Reference, and Workflow descriptions), `site/src/pages/{getting-started,home,reference,faq,skills,workflow}.ts`, `src/core/docs-site.test.ts`, `src/core/catalog*`, and `site/src/generated/skills.json`. PR #39 merged that branch to `origin/main` at `1c64437016e139cb85cdcab515b33fbcfd964127`. This overlap is an implementation prerequisite to rebase onto, not a duplicate; issue #37's tracker state does not affect this branch.
- No `GLOSSARY.md` exists at repository root; no ADR is added because this is a reversible documentation and validation change within ADR 0005.

## Slices

### Slice 1: Document direct skills CLI installation and record validation

- **Value:** A consumer can install all or selected shipped skills with `npx skills add cdierkens/skills`, understand project versus global scope, agent/skill/copy flags, lifecycle commands, telemetry, and listing status, and verify the documented workflow against recorded evidence. Contributors still find clone plus `pnpm dev link` as the local development path.
- **Scope:**
  - `README.md`
  - `site/src/pages/getting-started.ts`
  - `site/src/pages/home.ts`
  - `site/src/pages/reference.ts`
  - `site/src/pages/faq.ts`
  - `site/src/app.ts` installation/quickstart metadata only, preserving ticket #37 `pageDescription` updates after rebase
  - `src/core/readme.test.ts`
  - `src/core/docs-site.test.ts`
  - `docs/PLAN.md`
  - `TODO.md`
  - `docs/reports/manual-validation-skills-cli-install.md`
- **Behavior and failure paths:**
  - README opens Quickstart with "Install for use" showing project-first `npx skills add cdierkens/skills`, global `npx skills add -g cdierkens/skills`, `--list`, `--skill`, `-a opencode` / agent selection, `--copy`, Node/npx and network prerequisites, update/check/remove commands, lockfile/commit pinning, telemetry opt-outs, and the dated not-listed-on-skills.sh note; followed by "Local development" preserving clone, pnpm install, `pnpm dev link`, `pnpm dev link --check`, `pnpm dev validate`, and target flags/table.
  - Getting Started has matching sections with direct install before clone/link, states agent-specific project/global locations and agent/skill flags, keeps target table and success checks, and updates its lede. Home card and metadata describe both install paths. Reference adds direct install commands. FAQ has a direct-install question or note and keeps harness compatibility honest (OpenCode only smoke-tested; R16 open). Built HTML tests assert these strings.
  - Manual validation record runs in temporary directories with temporary HOME (never real home) and records Node/npx and `skills@1.12.1`, project and global install outputs, agent-specific target paths (`-a opencode` writes `.agents/skills`, `-a claude-code` writes `.claude/skills`), all-15 and single-skill selection, `--copy`, `skills-lock.json` source/commit/hash, `list`/`check`/`update`/`remove` behavior, `find cdierkens` miss and skills.sh 404, and scope limitations (OpenCode target and tested CLI version; other harnesses not exercised). If any documented command fails or differs, stop and update docs or escalate instead of claiming a pass.
  - Before editing, confirm PR #39's merge commit `1c64437016e139cb85cdcab515b33fbcfd964127` is on `origin/main` and rebase this branch on it, preserving both #37's site/SDLC and `pageDescription` metadata updates plus these install changes; stop only if that merge is missing from `origin/main` or overlap conflicts cannot be resolved cleanly. Only the merge commit being on `origin/main` and clean overlap resolution block this branch; issue #37's tracker state does not block it.
  - Static tests must not call the network or write real home directories; `pnpm check` remains deterministic.
- **Acceptance criteria:**
  - README contains project and global `npx skills add` commands, `-a`/agent choice, `--skill` and `--list`, `--copy`, Node/npx and network prerequisites, `skills-lock.json`/commit pinning, `list`/`check`/`update`/`remove` behavior, telemetry opt-outs, the dated skills.sh search-listing note, and retained clone/pnpm dev link Quickstart.
  - Built Getting Started, Home, Reference, and FAQ HTML match the direct install content and retained local-dev content; tests in `src/core/readme.test.ts` and `src/core/docs-site.test.ts` pass and assert the new strings.
  - `docs/PLAN.md` distribution table reflects the documented direct install path; `TODO.md:154` is replaced with a checked item for the direct skills CLI install path and an open item for deciding whether to add a native Claude plugin manifest or an OpenCode catalog, while release tags and vendoring remain open.
  - `docs/reports/manual-validation-skills-cli-install.md` exists with commands, outputs, tested CLI version, temp environment, agent-specific path checks, and scope limits; no unsupported harness claims.
  - `pnpm check` passes on a clean branch; release-stage deploy of the refreshed site follows `docs/agents/release.md` only after explicit approval, then all six live pages return HTTP 200 and the updated Getting Started, Home, Reference, and FAQ content appears while Skills and Workflow remain intact.
- **Verification:**
  - Focused: `pnpm exec vitest run src/core/readme.test.ts src/core/docs-site.test.ts`
  - Build: `pnpm docs:build`; inspect built HTML for direct install and local-dev strings
  - Repository gate: `pnpm check`
  - Manual QA in temporary HOME and project: run documented `npx --yes skills@1.12.1 add cdierkens/skills --list`, project and global installs, single-skill and all-skill selection, `--copy`, target path checks for `-a opencode` and `-a claude-code`, `list`, `check`, `update -y`, and `remove ... -y`; verify files and `skills-lock.json`; re-check `npx skills find cdierkens` and skills.sh route status
  - Release follow-up (separate gate): after merge and explicit release approval, run `pnpm exec alchemy deploy --stage prod` via `docs/agents/release.md`, then check all six live pages return HTTP 200 and that the updated Getting Started, Home, Reference, and FAQ pages show the new install guidance while Skills and Workflow remain intact
- **Docs updates:** `README.md`, site pages and metadata, `docs/PLAN.md`, `TODO.md`, `docs/reports/manual-validation-skills-cli-install.md`, tests.
- **Depends on:** PR #39's merge commit `1c64437016e139cb85cdcab515b33fbcfd964127` being on `origin/main` before implementation, so this branch can rebase on the overlapping README, PLAN, `site/src/app.ts` metadata, site-page, and docs-site-test changes; issue #37's tracker state does not block this branch. Planning branch already includes the selected discovery artifact and discovery challenge pass.
- **Rollback or stop:** Before release, revert the docs/tests/PLAN/TODO changes and remove the manual validation record; no package, config, generated skill data, or runtime code changes. Stop blocked if ticket #37 overlap cannot be resolved, if CLI commands fail in temp validation, if `skills.sh` status changes materially, or if release credentials/approval are missing; the live site remains on the prior build until an approved deploy.

## Risks and stop points

- **Ticket #37 file overlap:** PR #39 merged ticket #37's branch to `origin/main` at `1c64437016e139cb85cdcab515b33fbcfd964127`; issue #37's tracker state does not affect this branch. Rebase onto that commit and preserve #37's `pageDescription`/site updates plus these install changes; stop before editing only if the merge is missing from `origin/main` or conflicts cannot be resolved cleanly. Re-run `pnpm check` and both site test areas after resolving.
- **Third-party CLI behavior drift:** exercised only with `skills@1.12.1` and `opencode`/`claude-code` target paths (only OpenCode harness discovery is smoke-tested). If documented command flags, lockfile fields, or agent-specific install locations differ during validation, update the plan/spec assumptions and stop blocked rather than documenting unverifiable behavior. No claim beyond OpenCode harness testing.
- **Network or npx unavailability:** validation needs network and Node/npx. Record blocked with the missing dependency; do not fake outputs or wire network tests into CI.
- **Stale skills.sh directory status:** listing status may change between planning and release; re-check before merge and update the dated note.
- **Docs-site deployment:** live site changes require explicit release approval and Cloudflare credentials; deployment failure leaves the site on the prior revision and is reported for correction or rollback. The one-business-day health check remains a release follow-up obligation.
- **Scope creep from related distribution candidates:** plugin manifests, npm/OpenCode publishing, copy-install CLI, and release tags stay out of this ticket even though they share the install theme; record them as separate follow-up candidates only.

## Open questions

None.
