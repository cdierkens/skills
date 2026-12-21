---
title: Direct skill installation through the skills CLI
status: superseded
date: 2026-12-21
---

# Direct skill installation through the skills CLI

## Source

- Ticket: GitHub issue [#38](https://github.com/cdierkens/skills/issues/38), "docs: document direct skill installation through the skills CLI".
- Plan: `docs/plans/2026-12-21-direct-skills-install.md` (status `active`, approved 2026-12-21 after challenge round 6 `pass` / `proceed` at confidence 93).
- Glossary and ADRs: no root `GLOSSARY.md` term applies; existing ADR 0005 remains unchanged. No new ADR is required.

## Change summary

Document the community `skills` CLI as the direct consumer install path in README, the public docs site, `docs/PLAN.md`, and `TODO.md`, while preserving clone plus `pnpm dev link` as the local development path. Add deterministic static tests for the new documentation and record a manual validation report from temporary-project and temporary-HOME runs of `skills@1.12.1`.

No application code, package configuration, generated skill catalog, shipped skill, eval scenario, CI workflow, or Cloudflare stack changes. The release contract already covers deploying the refreshed docs site after explicit release approval.

## Code touchpoints

- `README.md:9-29`: Prerequisites and Quickstart currently describe only clone, `pnpm install`, `pnpm dev link`, `pnpm dev link --check`, and `pnpm dev validate`. Split Quickstart into `### Install for use` first and `### Local development` second. Keep the existing `## Skills`, `## SDLC stages and gates`, `## Install targets`, `## Layout`, `## Commands`, `## Documentation map`, and deployment sections intact, including the generated catalog block and target table.
- `site/src/pages/getting-started.ts:20-112`: Lede currently says "Go from a fresh clone to verified local skill links in a few commands." Add direct-install content before local development. Add a Prerequisites bullet for Node.js with npx and network access; add an `Install for use` section with commands, scope/agent paths, skill/copy flags, lifecycle commands, telemetry note, dated skills.sh status, R16 scope note, and validation report link; rename the current `Clone and install` heading to `Clone for local development`; preserve Link and check, Targets and options, Project scope, and Success check content and target table.
- `site/src/pages/home.ts:35`: Replace the Getting started card copy with direct-install and local-development wording.
- `site/src/pages/reference.ts:5-17`: Add rows to the `commands` table for `npx skills add cdierkens/skills`, `npx skills list`, `npx skills check`, `npx skills update`, and `npx skills remove <skill>` as specified below.
- `site/src/pages/faq.ts:11-64`: Add a `How do I install skills without cloning?` section before `How do I check link freshness?` with direct-install commands, scope/agent/skill/copy flags, Node/npx/network prerequisites, lifecycle commands, telemetry, dated skills.sh listing status, R16 scope, and validation report link. Preserve existing link freshness, collision, harness, SDLC, deprecated, and catalog FAQ sections.
- `site/src/app.ts:25-35`: Update `pageDescription` strings for `Faq`, `GettingStarted`, `Home`, and `Reference` to the exact texts in the data shapes below.
- `src/core/readme.test.ts`: Add a deterministic test for the new direct-install documentation and ordering as specified in Test cases; preserve all existing README tests.
- `src/core/docs-site.test.ts`: Update Home/Getting Started/Reference/FAQ tests and the exact metadata description assertions as specified in Test cases; preserve all existing catalog/SDLC/deployment tests.
- `docs/PLAN.md:245`: Replace the `skills.sh` style install distribution row with the documented direct skills CLI path and validation reference.
- `TODO.md:154`: Replace the combined public-install-path checkbox with the two items specified below.
- `docs/reports/manual-validation-skills-cli-install.md`: New manual validation record with tested CLI version, temporary environment, command outputs, agent-path observations, lifecycle results, listing status, and limitations.

## Data and interface shapes

No runtime types or schemas change. Required documentation strings and source shapes:

- README direct-install ordering test anchors: `### Install for use` must appear before `### Local development`; the first `npx skills add cdierkens/skills` command must appear before `git clone`.
- README and Getting Started direct-install command set: `npx skills add cdierkens/skills`, `npx skills add -g cdierkens/skills`, `npx skills add cdierkens/skills --list`, `-a <agent>` with examples `-a opencode` and `-a claude-code`, `--skill <name>` and `--skill '*'`, `--copy`, and noninteractive `-y`.
- Path and lock descriptions: project installs with `-a opencode` create `./.agents/skills/`; `-a claude-code` creates `./.claude/skills/`; global `-g` uses `~/.agents/skills/` or `~/.claude/skills/` matching the agent; project installs record source, commit, and content hash in `skills-lock.json` (exact phrase `record source, commit, and content hash`); other agents use their own CLI target directories.
- Lifecycle command set: `npx skills list`, `npx skills check`, `npx skills update`, and `npx skills remove <skill>`.
- Prerequisite string: `Node.js with npx and network access` for the direct install path; existing Node 24.11.1 repository and Node 22 installed-script prerequisites stay.
- Telemetry strings: `DISABLE_TELEMETRY=1` and `DO_NOT_TRACK=1` as opt-outs; state the CLI sends anonymous usage telemetry by default.
- Listing statement: `As of 2026-12-21` and `does not appear in skills.sh search`; state direct GitHub install works without claiming directory listing.
- Harness scope statement: only OpenCode model-invoked discovery has been smoke-tested in this repo; other harnesses remain unverified (R16).
- Validation reference: `docs/reports/manual-validation-skills-cli-install.md`.
- Manual validation report sections: date, command/version (`skills@1.12.1`), scope, temporary environment, discovery/list result, single-skill install (`--skill limited-comments`), all-15 project install, global install, agent-specific target checks (`-a opencode` and `-a claude-code`), copy fallback, lockfile fields, lifecycle command results, skills.sh status, and limitations.
- `site/src/app.ts` exact `pageDescription` values:
  - `Faq`: `Troubleshooting and success checks for direct installation, link freshness, collisions, harness compatibility, and the ticket lifecycle.`
  - `GettingStarted`: `Direct skills CLI installation, local clone and link setup, prerequisites, harness targets, and success checks for Dierkens Agent Skills.`
  - `Home`: `Public docs for Dierkens Agent Skills, a personal agent skills library with direct skills CLI installation, an eight-stage SDLC workflow, grilling rounds, confidence checks, and decision overviews.`
  - `Reference`: `CLI and direct install commands, bucket layout, and links to planning, SDLC, ADR, measurement, eval, risk, and release docs.`
- `site/src/pages/home.ts` card text exact string: `Install the shipped skills with the skills CLI, or clone the repo to link and verify local development.`
- `site/src/pages/getting-started.ts` lede exact string: `Install the shipped skills with the skills CLI, or clone the repository to link and verify local development.` and heading `Clone for local development`.
- `site/src/pages/reference.ts` added command rows:
  - `command: "npx skills add cdierkens/skills"`, meaning `"Install shipped skills without cloning this repo. Add -g for global, -a <agent> for a target, --skill <name> for a subset, --list to preview, or --copy for copied files."`
  - `command: "npx skills list"`, meaning `"List installed skills and status."`
  - `command: "npx skills check"`, meaning `"Check installed skills for upstream updates and local changes."`
  - `command: "npx skills update"`, meaning `"Update installed skills from tracked sources."`
  - `command: "npx skills remove <skill>"`, meaning `"Remove an installed skill."`
- `docs/PLAN.md:245` replacement row: `| Direct \`skills\` CLI install (\`npx skills add cdierkens/skills\`) | Documented and smoke-tested with skills CLI 1.12.1. Standard \`SKILL.md\` folders let the ecosystem installer discover all 15 shipped skills while excluding deprecated and draft trees. Project scope is default; \`-g\` installs globally; \`--copy\` copies files. The repo does not appear in skills.sh search as of 2026-12-21. See \`docs/reports/manual-validation-skills-cli-install.md\`. |`
- `TODO.md:154` replacement lines:
  - `- [x] Document and add the direct skills CLI install path (`npx skills add cdierkens/skills`)`
  - `- [ ] Decide whether to add a native Claude plugin manifest or an OpenCode catalog`

## Test cases

1. **README direct-install documentation and order.** Add `it("documents direct skills CLI installation before local development", ...)` to `src/core/readme.test.ts`.
   - Assert `readme.indexOf("### Install for use") > -1`, `readme.indexOf("### Local development") > readme.indexOf("### Install for use")`, and `readme.indexOf("npx skills add cdierkens/skills") < readme.indexOf("git clone")`.
   - Assert `readme` contains `npx skills add cdierkens/skills`, `npx skills add -g cdierkens/skills`, `npx skills add cdierkens/skills --list`, `-a <agent>`, `-a opencode`, `-a claude-code`, `--skill <name>`, `--skill '*'`, `--copy`, `-y`, `./.agents/skills/`, `./.claude/skills/`, `~/.agents/skills/`, `~/.claude/skills/`, `skills-lock.json`, `record source, commit, and content hash`, `Node.js with npx and network access`, `npx skills list`, `npx skills check`, `npx skills update`, `npx skills remove`, `DISABLE_TELEMETRY=1`, `DO_NOT_TRACK=1`, `As of 2026-12-21`, `does not appear in skills.sh search`, `R16`, and `docs/reports/manual-validation-skills-cli-install.md`.
   - This test fails before implementation because the sections and strings are absent; all existing README tests, including the `# Dierkens Agent Skills` brand title, continue to pass.

2. **Getting Started direct-install content and order.** Extend the existing `renders getting started prerequisites, commands, targets, project scope, and success checks` test in `src/core/docs-site.test.ts`.
   - Keep all existing clone, target, project-scope, success-check, generated-count, and `Dierkens Agent Skills` brand assertions.
   - Add assertions that the built `getting-started.html` contains `Install for use`, `Clone for local development`, `Install the shipped skills with the skills CLI, or clone the repository to link and verify local development.`, and the direct-install commands, paths, prerequisites, telemetry, lifecycle, listing, R16, and validation reference strings from the data shapes above. Use escaped forms for placeholders in built HTML, for example `-a &lt;agent&gt;`, `--skill &lt;name&gt;`, and `--copy`.
   - Assert `html.indexOf("Install for use")` is greater than `-1` and less than `html.indexOf("Clone for local development")`.
   - This test fails before implementation because the existing lede and sections lack direct-install content and the current heading is `Clone and install`.

3. **Home card and page metadata.** Update `renders landing purpose, stage summary, and primary quickstart links` and `renders exact page meta descriptions for the current SDLC` in `src/core/docs-site.test.ts`.
   - Assert `index.html` contains `Install the shipped skills with the skills CLI, or clone the repo to link and verify local development.` and does not contain the old `Check prerequisites, clone the repo, install, link, and verify your local setup.` sentence.
   - Update the exact metadata assertions to the new `Home`, `Faq`, `GettingStarted`, and `Reference` `pageDescription` values above, and add `GettingStarted` to the metadata description table (expected `getting-started.html`). Keep the no-stale-SDLC phrases assertions and PR #40's `Dierkens Agent Skills` brand in the Home/Getting Started descriptions and page copy.
   - This test fails before implementation because current metadata and card copy use the old strings.

4. **Reference command rows and full meanings.** Extend `renders reference commands, layout, and configured GitHub doc links` in `src/core/docs-site.test.ts`.
   - Assert `reference.html` contains `npx skills add cdierkens/skills`, `npx skills list`, `npx skills check`, `npx skills update`, `npx skills remove`, `Install shipped skills without cloning this repo. Add -g for global, -a &lt;agent&gt; for a target, --skill &lt;name&gt; for a subset, --list to preview, or --copy for copied files.`, `List installed skills and status.`, `Check installed skills for upstream updates and local changes.`, `Update installed skills from tracked sources.`, and `Remove an installed skill.`
   - Keep all existing reference/deployment/doc-link assertions. This fails before implementation because the rows are absent.

5. **FAQ direct install and honest listing scope.** Extend `renders FAQ troubleshooting, collision handling, harness compatibility, and route choice success checks` in `src/core/docs-site.test.ts`.
   - Assert `faq.html` contains `How do I install skills without cloning?`, `npx skills add cdierkens/skills`, `npx skills add -g cdierkens/skills`, `-a &lt;agent&gt;`, `--skill &lt;name&gt;`, `--list`, `--copy`, `Node.js with npx and network access`, `npx skills list`, `npx skills check`, `npx skills update`, `npx skills remove`, `DISABLE_TELEMETRY=1`, `DO_NOT_TRACK=1`, `As of 2026-12-21`, `does not appear in skills.sh search`, `R16`, and `docs/reports/manual-validation-skills-cli-install.md`.
   - Keep existing `Success check` count at or above 3 and existing harness/link assertions. This fails before implementation because the FAQ section is absent.

6. **No new runtime or catalog tests.** Existing `src/core/catalog.test.ts`, `src/core/docs-deploy.test.ts`, `docs-site.test.ts` catalog tests, and validation tests continue to enforce unchanged generated data and layout.

## Verification commands

- Focused tests before/after implementation: `pnpm exec vitest run src/core/readme.test.ts src/core/docs-site.test.ts`
- Docs build: `pnpm docs:build`
- Full repository gate: `pnpm check`
- Manual QA in temporary HOME and project (never real home), all with `npx --yes skills@1.12.1`: `--version`; `add cdierkens/skills --list`; single-skill project install `add cdierkens/skills --skill limited-comments -a opencode --copy -y`; all-15 project install `add cdierkens/skills -a opencode --copy -y`; global install `add -g cdierkens/skills -a opencode --copy -y`; `add cdierkens/skills --skill limited-comments -a claude-code --copy -y` path check; `list --json`; `check`; `update -y`; `remove limited-comments -y`; `find cdierkens` (miss); and HTTP status for `https://skills.sh/cdierkens/skills` (404). Record outputs and scope in `docs/reports/manual-validation-skills-cli-install.md`.
- After merge and explicit release approval only: `pnpm exec alchemy deploy --stage prod` per `docs/agents/release.md`, then verify HTTP 200 for `/`, `/getting-started`, `/skills`, `/workflow`, `/reference`, and `/faq`; verify updated install content on Getting Started, Home, Reference, and FAQ while Skills and Workflow remain intact.

## Docs and generated updates

- Update current-state docs and tests listed under Code touchpoints: README, Getting Started, Home, Reference, FAQ, app metadata, readme tests, docs-site tests, `docs/PLAN.md`, `TODO.md`.
- Add `docs/reports/manual-validation-skills-cli-install.md`.
- No generated catalog changes (`pnpm dev catalog --write` should produce no diff); no shipped skill or eval files change.
- Release docs update is the live docs deployment through `docs/agents/release.md`, not a config or workflow change.

## Rollback and stop points

- Before release, revert the docs/tests/PLAN/TODO changes and delete the manual validation report; no runtime code, package, lockfile, generated catalog, or cloud resource change requires rollback.
- Stop blocked and route to the human if current `origin/main` at `5b911de` (which includes PR #39's `1c64437016e139cb85cdcab515b33fbcfd964127` and PR #40's `Dierkens Agent Skills` brand rename) is not an ancestor of the implementation branch, or if overlap conflicts cannot preserve #37's site updates, PR #40's brand copy/tests, and this spec cleanly; the branch has already been rebased onto `5b911de`.
- Stop blocked if the `skills` CLI behaves differently from the documented commands, paths, lockfile, or listing status in manual QA, or if network/npx is unavailable; update only after human/spec confirmation, never fake results.
- Stop for a new plan if any behavior or scope gap appears while editing docs or tests rather than deciding it in the spec.
- Stop before deploy if release approval or Cloudflare credentials are missing; live site remains on the prior build.

## Open gaps

None.
