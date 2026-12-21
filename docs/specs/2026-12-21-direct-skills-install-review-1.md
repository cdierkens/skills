---
title: Direct skills CLI installation review fixes
status: superseded
date: 2026-12-21
Supersedes: docs/specs/2026-12-21-direct-skills-install.md
---

# Direct skills CLI installation review fixes

## Source

- Ticket: GitHub issue [#38](https://github.com/cdierkens/skills/issues/38)
- Plan: `docs/plans/2026-12-21-direct-skills-install.md` (active)
- Prior spec: `docs/specs/2026-12-21-direct-skills-install.md` (active)
- Review report: `docs/reports/review-change-direct-skills-install-round-1.report.json` (`partial` / `revise`, accepted findings S1, S2, S3, T1, T2, T3, F2, F5)
- Glossary and ADRs: none new; ADR 0005 unchanged.

## Change summary

Apply the eight accepted review findings inside the approved plan behavior and scope. Documentation and tests only: clarify telemetry versus security-audit opt-outs, global lifecycle scope, `-y` confirmation risk, Getting Started direct-install success checks, scoped tests, and the TODO freshness date. Expand manual validation to cover default link/agent detection and global lifecycle commands. No new product/scope decision, no new human spec approval, no runtime/package/catalog/workflow changes.

## Code touchpoints

- `README.md` `### Install for use` section (lines 19-35): keep existing direct-install content and add:
  - Keep the existing flag and agent-detection sentence `Use \`-a <agent>\` to choose an agent, \`--skill <name>\` or \`--skill '*'\` to select skills, \`--list\` to preview available skills, and \`--copy\` to copy files instead of linking. The CLI detects installed agents when no agent is specified.` and replace only its `-y for noninteractive runs` clause with: `Use \`-y\` only for trusted sources or automation because it skips all confirmation prompts, including security-risk warnings; without \`-y\`, critical security findings fail closed in non-interactive runs.`
  - Expand lifecycle text to include: `These commands default to project scope; add \`-g\` for global installs (\`npx skills list -g\`, \`npx skills check -g\`, \`npx skills update -g\`, and \`npx skills remove -g <skill>\`).`
  - Replace telemetry text with: `The \`skills\` CLI sends anonymous usage telemetry by default. \`DISABLE_TELEMETRY=1\` and \`DO_NOT_TRACK=1\` disable both anonymous telemetry and skills.sh security-audit requests; use \`--no-telemetry\` for a telemetry-only opt-out that keeps security audits enabled.`
  - Keep the dated `As of 2026-12-21` listing sentence and `Only OpenCode model-invoked discovery has been smoke-tested in this repository; other harnesses remain unverified (R16).` inside the same section.
- `site/src/pages/getting-started.ts` `Install for use` and `Success check` sections:
  - Mirror the README `-y` security caveat, global lifecycle `-g` forms, and telemetry/audit/`--no-telemetry` wording in the `Install for use` section with the same exact plain-text phrases (built HTML will escape `<` as `&lt;`).
  - In `Success check`, prepend a direct-install bullet and label existing bullets as local-development checks:
    - `Direct install: npx skills list shows installed skills, and project skills-lock.json records source, commit, and content hash; global installs use -g and the CLI's global lock.`
    - `Local development: pnpm dev link --check exits 0 and reports ${skillCount} current, 0 missing, 0 mismatched, 0 stale, and 0 collisions for both default targets.`
    - `Local development: pnpm dev validate prints Validated ${skillCount} skill(s), 0 draft(s), ${deprecatedCount} deprecated.`
    - `Local development: pnpm dev catalog --check exits 0 with Catalog is up to date (${skillCount} skill(s)).`
- `site/src/pages/faq.ts` direct-install FAQ section (`How do I install skills without cloning?`):
  - Expand direct-install lifecycle answer with the global `-g` sentence and global forms, and replace telemetry sentence with the same telemetry/audit/`--no-telemetry` wording from README.
  - Keep the unique direct-install answer scope sentence `Only OpenCode model-invoked discovery has been smoke-tested in this repository; R16 remains open for other harnesses.`
- `site/src/pages/reference.ts` `commands` table: update the four lifecycle meanings:
  - `npx skills list`: `List installed project skills and status. Add -g to list global skills.`
  - `npx skills check`: `Check installed project skills for upstream updates and local changes. Add -g for global skills.`
  - `npx skills update`: `Update installed project skills from tracked sources. Add -g for global skills.`
  - `npx skills remove <skill>`: `Remove an installed project skill. Add -g to remove a global skill.`
- `src/core/readme.test.ts` test `documents direct skills CLI installation before local development`: remove bare `-y` and `R16` from the assertion list and use the unique direct-section phrases (`-y only for trusted sources or automation`, `skips all confirmation prompts, including security-risk warnings`, `other harnesses remain unverified (R16)`). Slice README between `### Install for use` and `### Local development`, strip Markdown backticks from that slice with `.replaceAll("\`", "")`, and assert prose phrases against the stripped slice so backtick formatting does not cause contradictions; keep the command/subheading/order assertions. Add global lifecycle and telemetry/audit assertions.
- `src/core/docs-site.test.ts` tests `renders getting started...`, `renders reference commands...`, and `renders FAQ...`:
  - Getting Started test adds assertions for escaped new global lifecycle/telemetry/`-y`/success-check strings and scopes all four Success check bullets with `sectionFor(html, "Success check")`.
  - Reference test updates the four lifecycle meaning assertions to the exact new strings above.
  - FAQ test uses `sectionFor(html, "How do I install skills without cloning?")` for direct-install assertions, asserts `R16 remains open for other harnesses` inside that section, and adds new global lifecycle and telemetry/audit assertions. Remove the page-global bare `R16` assertion from the FAQ loop.
- `TODO.md:5`: update `Last updated: 2026-12-20` to `Last updated: 2026-12-21`.
- `docs/reports/manual-validation-skills-cli-install.md`: update with new temporary-HOME/project runs that cover:
  - Bare documented `npx --yes skills@1.12.1 add cdierkens/skills -y --no-telemetry` in an empty temp project and temp HOME with a detectable agent seeded, for example an empty `$HOME/.claude` directory (skills@1.12.1 detects Claude Code via `$HOME/.claude`). Run in a clean environment that clears host agent env vars (`OPENCODE`, `OPENCODE_CLIENT`, `AI_AGENT`, `CLAUDECODE`, `CLAUDE_CODE`, `CURSOR_*`, `GEMINI_CLI`, `CODEX_*`, `REPL_ID`, `COPILOT_*`, `ANTIGRAVITY_AGENT`, `AUGMENT_AGENT`, `CLAUDE_CONFIG_DIR`, `XDG_*`) or sets only `HOME` and `PATH`, then rerun the seeded bare command. Record detected agent(s), created paths, default copy/link behavior, symlinks (if any), lockfile fields, and all-15 count. If detection cannot be exercised reliably, record agent detection as unverified in the report limitations and narrow the docs claim.
  - Bare global `npx --yes skills@1.12.1 add -g cdierkens/skills -y --no-telemetry`: record temp HOME paths and global lock.
  - Default (non-`--copy`) install for `-a claude-code` in a temp project: inspect `./.claude/skills/limited-comments` (symlink versus canonical copy) and compare with `--copy` behavior.
  - Global lifecycle in temp HOME/project: `npx --yes skills@1.12.1 list -g --json` (this subcommand rejects `--no-telemetry`), `npx --yes skills@1.12.1 check -g --no-telemetry`, `npx --yes skills@1.12.1 update -g -y --no-telemetry`, and `npx --yes skills@1.12.1 remove -g limited-comments -y --no-telemetry`; record counts and exit 0.
  - Note that `DISABLE_TELEMETRY=1`/`DO_NOT_TRACK=1` also disable skills.sh security audits, `--no-telemetry` is telemetry-only, and validation uses `--no-telemetry` so audit checks remain enabled where supported; audit warning prompts were not exercised against a flagged skill.
  - Update scope limitations so no unverified default behavior is implied.

## Data and interface shapes

No runtime data shapes change. Required exact documentation phrases:

- `These commands default to project scope; add -g for global installs`
- `npx skills list -g`, `npx skills check -g`, `npx skills update -g`, `npx skills remove -g <skill>`
- `DISABLE_TELEMETRY=1` and `DO_NOT_TRACK=1` `disable both anonymous telemetry and skills.sh security-audit requests`
- `--no-telemetry` `keeps security audits enabled`
- `-y only for trusted sources or automation`
- `skips all confirmation prompts, including security-risk warnings`
- `Direct install: npx skills list shows installed skills, and project skills-lock.json records source, commit, and content hash; global installs use -g and the CLI's global lock.`
- `Local development: pnpm dev link --check exits 0`
- `R16 remains open for other harnesses` (FAQ direct-install section)
- `other harnesses remain unverified (R16)` (README/Getting Started direct-install sections)

## Test cases

1. **README direct-install scoped assertions.** Update `documents direct skills CLI installation before local development` in `src/core/readme.test.ts`.
   - Slice `const direct = readme.slice(readme.indexOf("### Install for use"), readme.indexOf("### Local development")).replaceAll("\`", "")`; assert heading order and `npx skills add...` before `git clone` on full README as before.
   - Assert the plain-text direct slice contains all original required strings except remove bare `-y` and `R16` entries, and add `default to project scope; add -g for global installs`, `npx skills list -g`, `npx skills check -g`, `npx skills update -g`, `npx skills remove -g <skill>`, `disable both anonymous telemetry and skills.sh security-audit requests`, `--no-telemetry`, `keeps security audits enabled`, `-y only for trusted sources or automation`, `skips all confirmation prompts, including security-risk warnings`, and `other harnesses remain unverified (R16)`.
   - The test fails before implementation because the new global/telemetry/`-y` phrases are absent and scoped assertions cannot be satisfied by deployment/OpenCode text elsewhere.

2. **Getting Started assertions and direct-install success check.** Extend `renders getting started prerequisites, commands, targets, project scope, and success checks` in `src/core/docs-site.test.ts`.
   - Add assertions for escaped global forms and new phrases: `default to project scope; add -g for global installs`, `npx skills list -g`, `npx skills check -g`, `npx skills update -g`, `npx skills remove -g &lt;skill&gt;`, `disable both anonymous telemetry and skills.sh security-audit requests`, `--no-telemetry`, `keeps security audits enabled`, `-y only for trusted sources or automation`, `skips all confirmation prompts, including security-risk warnings`.
   - Scope the success checks with `const successCheck = sectionFor(html, "Success check");` and assert all four bullets with labels: `Direct install: npx skills list shows installed skills, and project skills-lock.json records source, commit, and content hash; global installs use -g and the CLI's global lock.`, `Local development: pnpm dev link --check exits 0`, `Local development: pnpm dev validate prints`, and `Local development: pnpm dev catalog --check exits 0`.
   - Keep prior direct-install ordering, clone/target table, project scope, and generated-count assertions.
   - Fails before implementation because the strings/success check are absent.

3. **Reference updated meanings.** Update `renders reference commands, layout, and configured GitHub doc links` in `src/core/docs-site.test.ts`.
   - Replace the four prior lifecycle meaning assertions with exact new meanings: `List installed project skills and status. Add -g to list global skills.`, `Check installed project skills for upstream updates and local changes. Add -g for global skills.`, `Update installed project skills from tracked sources. Add -g for global skills.`, and `Remove an installed project skill. Add -g to remove a global skill.`
   - Keep all other Reference assertions. Fails before implementation because old meanings lack project/global scope guidance.

4. **FAQ scoped R16 and new global/telemetry content.** Update `renders FAQ troubleshooting, collision handling, harness compatibility, and route choice success checks` in `src/core/docs-site.test.ts`.
   - Use `const directInstall = sectionFor(html, "How do I install skills without cloning?");` and run direct-install assertions against `directInstall`, including `default to project scope; add -g for global installs`, `npx skills list -g`, `npx skills check -g`, `npx skills update -g`, `npx skills remove -g &lt;skill&gt;`, `disable both anonymous telemetry and skills.sh security-audit requests`, `--no-telemetry`, `keeps security audits enabled`, and the unique phrase `R16 remains open for other harnesses`.
   - Remove `R16` from the page-global loop while keeping the existing harness `risk R16 remains open` assertion. Fails before implementation on the missing global lifecycle and telemetry/audit phrases; the scoped R16 assertion is a removal guard, since the new answer already contains the phrase before this review-fix implementation.

5. **TODO freshness and manual validation evidence.** No unit test for `TODO.md`; verify with `grep -n "Last updated: 2026-12-21" TODO.md` and inspect the manual validation report for the new bare/default/global lifecycle sections. The report must state `--no-telemetry`, audit-suppression scope, and observed paths/symlinks/lockfiles.

6. **Existing scope checks remain green.** Focused README/docs-site tests, other docs-site/catalog/deploy tests, and `pnpm check` remain passing; no catalog/skill/package changes.

## Verification commands

- Focused pre/post tests: `pnpm exec vitest run src/core/readme.test.ts src/core/docs-site.test.ts`
- Docs build and full gate: `pnpm docs:build`; `pnpm check`
- TODO date check: `grep -n "Last updated: 2026-12-21" TODO.md`
- Manual QA in temporary HOME and temp projects with `npx --yes skills@1.12.1` (prefer `--no-telemetry` so audit support remains enabled):
  - Bare default: in a clean environment that clears host agent env vars (`OPENCODE`, `OPENCODE_CLIENT`, `AI_AGENT`, `CLAUDECODE`, `CLAUDE_CODE`, `CURSOR_*`, `GEMINI_CLI`, `CODEX_*`, `REPL_ID`, `COPILOT_*`, `ANTIGRAVITY_AGENT`, `AUGMENT_AGENT`, `CLAUDE_CONFIG_DIR`, `XDG_*`) or provides only `HOME` and `PATH`, seed an empty temporary-HOME `.claude` directory and run `add cdierkens/skills -y --no-telemetry` in an empty temp project without `-a`; inspect detected agent(s), `.agents/skills`/agent paths, symlink/copy mode, `skills-lock.json` count and fields. If detection cannot be exercised, record it as unverified in the report limitations and narrow docs.
  - Bare global: `add -g cdierkens/skills -y --no-telemetry`; inspect `~/.agents/skills` and `~/.agents/.skill-lock.json`.
  - Default vs copy on Claude Code target: `add cdierkens/skills --skill limited-comments -a claude-code -y --no-telemetry`; inspect `.claude/skills/limited-comments` symlink or copy and compare `--copy` run.
  - Global lifecycle: after global install in temp HOME, run `list -g --json` (no `--no-telemetry`; this subcommand rejects it), `check -g --no-telemetry`, `update -g -y --no-telemetry`, and `remove -g limited-comments -y --no-telemetry`; record counts/exit codes.
  - Keep existing project single-skill/all-15/copy/lifecycle runs or rerun with `--no-telemetry`; record `find cdierkens` miss and skills.sh 404.
- Release deployment remains later-stage and requires explicit approval per `docs/agents/release.md`.

## Docs and generated updates

- Update README, Getting Started, FAQ, Reference meanings, README/docs-site tests, TODO freshness date, and manual validation report.
- No generated catalog changes; no shipped skills or evals change; no package/config/workflow changes.

## Rollback and stop points

- Revert this review-fix commit if tests fail or findings require behavior/scope changes outside the approved plan; original active spec remains unchanged until this revision passes its challenge, then only its status metadata changes to `superseded`.
- Stop and route to `write-plan`/human if any finding requires a product/scope/behavior decision or if `skills@1.12.1` default/global behavior contradicts the documented claims during validation.
- Stop before release deploy without explicit release approval/credentials.

## Open gaps

None.
