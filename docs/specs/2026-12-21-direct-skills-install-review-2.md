---
title: Direct skills CLI installation review round 2 fixes
status: active
date: 2026-12-21
Supersedes: docs/specs/2026-12-21-direct-skills-install-review-1.md
---

# Direct skills CLI installation review round 2 fixes

## Source

- Ticket: GitHub issue [#38](https://github.com/cdierkens/skills/issues/38)
- Plan: `docs/plans/2026-12-21-direct-skills-install.md` (active)
- Prior spec: `docs/specs/2026-12-21-direct-skills-install-review-1.md` (active, will be superseded after this revision passes)
- Original spec: `docs/specs/2026-12-21-direct-skills-install.md` (superseded)
- Review report: `docs/reports/review-change-direct-skills-install-round-2.report.json` (`partial` / `revise`, accepted findings M1, M2, M3, M4, M5)
- Glossary and ADRs: no new terms; ADR 0005 unchanged.

## Change summary

Address the five accepted round 2 findings inside the approved plan behavior and scope. Documentation and tests only: qualify `--no-telemetry` by command, document actual single-target copy versus multi-target canonical-copy/symlink defaults, align FAQ direct-install success wording, use boundary-aware assertions for bare project commands, and document `check`/`update` scope auto-detection with `-p`/`-g`. No library behavior, runtime, package, catalog, or workflow change. The M2 wording correction documents the observed `skills@1.12.1` behavior accurately and does not change this repo's behavior; no new human plan approval is required.

## Code touchpoints

- `README.md` `### Install for use`:
  - Replace the copy/link clause in the flags paragraph and add the single-target versus multi-target behavior sentences: `Use \`-a <agent>\` to choose an agent, \`--skill <name>\` or \`--skill '*'\` to select skills, \`--list\` to preview available skills, and \`--copy\` to force copied files at every target instead of links. Single-target explicit installs (\`-a opencode\` or \`-a claude-code\`) write copied files into that agent's directory by default. Multi-target or detected-agent installs create canonical copies under \`.agents/skills/\` and symlink other target directories to them. The CLI detects installed agents when no agent is specified. Use \`-y\` only for trusted sources or automation because it skips all confirmation prompts, including security-risk warnings; without \`-y\`, critical security findings fail closed in non-interactive runs.`
  - Replace lifecycle scope sentence with: `Manage installed skills with \`npx skills list\`, \`npx skills check\`, \`npx skills update\`, and \`npx skills remove <skill>\`. \`list\` and \`remove\` default to project scope; add \`-g\` for global installs (\`npx skills list -g\`, \`npx skills remove -g <skill>\`). \`check\` and \`update\` auto-detect scope when no flag is given: non-interactive runs use project scope when project skills exist and otherwise global, while interactive \`update\` prompts for scope. Use \`-p\` to force project scope or \`-g\` to force global scope (\`npx skills check -p\`, \`npx skills check -g\`, \`npx skills update -p\`, \`npx skills update -g\`).`
  - Replace telemetry paragraph with: `The \`skills\` CLI sends anonymous usage telemetry by default. \`DISABLE_TELEMETRY=1\` and \`DO_NOT_TRACK=1\` disable both anonymous telemetry and skills.sh security-audit requests. For a telemetry-only opt-out that keeps security audits enabled, pass \`--no-telemetry\` to \`add\`, \`check\`, \`update\`, or \`remove\`; \`list\` rejects \`--no-telemetry\` (listing performs no audit request), so use the environment variables or omit the flag for \`list\`.`
- `site/src/pages/getting-started.ts` `Install for use` and `Success check`:
  - Mirror the exact README plain-text flag/copy/link wording, lifecycle scope wording, and telemetry qualification (built HTML escapes `<` as `&lt;`).
  - Keep the four Success check bullets from review-1 spec unchanged except agent path wording not affected.
- `site/src/pages/faq.ts` direct-install answer:
  - Mirror the same flags/copy-link wording, lifecycle scope wording, and telemetry qualification.
  - Change success check to: `Success check: npx skills list shows installed skills, and project skills-lock.json records source, commit, and content hash; global installs use -g and the CLI's global lock.`
- `site/src/pages/reference.ts` `commands` table meanings:
  - `npx skills add cdierkens/skills`: `Install shipped skills without cloning this repo. Add -g for global, -a <agent> for a target, --skill <name> for a subset, --list to preview, or --copy to force copied files at every target. Single-target explicit installs copy files into that agent's directory by default; multi-target or detected-agent installs create canonical .agents/skills/ copies and symlink other target directories.`
  - `npx skills list`: `List installed project skills and status. Add -g to list global skills.` (unchanged)
  - `npx skills check`: `Check installed skills for upstream updates and local changes. Auto-detects project when project skills exist, otherwise global; use -p or -g to force scope.`
  - `npx skills update`: `Update installed skills from tracked sources. Auto-detects project when project skills exist, otherwise global in non-interactive runs; interactive update prompts for scope; use -p or -g to force scope.`
  - `npx skills remove <skill>`: `Remove an installed project skill. Add -g to remove a global skill.` (unchanged)
- `src/core/readme.test.ts` test `documents direct skills CLI installation before local development`:
  - Use boundary-aware regex for code-block commands on the backtick-stripped direct slice: `/(?:^|\n)npx skills add cdierkens\/skills(?:\n|$)/`, `/(?:^|\n)npx skills add -g cdierkens\/skills(?:\n|$)/`, and `/(?:^|\n)npx skills add cdierkens\/skills --list(?:\n|$)/`.
  - Assert the exact project-scope sentence `Manage installed skills with npx skills list, npx skills check, npx skills update, and npx skills remove <skill>.` so removing bare commands cannot be masked by `-g` forms.
  - Remove old scope phrase `default to project scope; add -g for global installs`; replace with new scope/telemetry/copy phrases:
    - `Single-target explicit installs (-a opencode or -a claude-code) write copied files into that agent's directory by default.`
    - `Multi-target or detected-agent installs create canonical copies under .agents/skills/ and symlink other target directories to them.`
    - `list and remove default to project scope; add -g for global installs`
    - `check and update auto-detect scope when no flag is given`
    - `non-interactive runs use project scope when project skills exist and otherwise global`
    - `interactive update prompts for scope`
    - `npx skills check -p`, `npx skills check -g`, `npx skills update -p`, `npx skills update -g`
    - `pass --no-telemetry to add, check, update, or remove`
    - `list rejects --no-telemetry`
    - `listing performs no audit request`
    - `use the environment variables or omit the flag for list`
  - Keep existing unique direct-section phrases for `-y`, audit env vars, `--no-telemetry` telemetry-only, lifecycle flags, paths, listing, R16, and validation link where still present.
- `src/core/docs-site.test.ts`:
  - Getting Started test: add boundary-aware assertion for the exact `<pre><code>npx skills add cdierkens/skills\nnpx skills add -g cdierkens/skills\nnpx skills add cdierkens/skills --list</code></pre>` block (or equivalent HTML-escaped newline content) and exact project-scope sentence with `&lt;skill&gt;`; add new copy/link, scope, telemetry phrases (escaped where needed). Keep `sectionFor(html, "Success check")` four-bullet assertions.
  - Reference test: update full meaning assertions for the add row and `npx skills check`/`npx skills update` rows to the new meanings above (escaped `&lt;agent&gt;`/`&lt;name&gt;` in add meaning); keep list/remove meanings.
  - FAQ test scoped to `sectionFor(html, "How do I install skills without cloning?")`: use boundary/exact-sentence assertions for bare add sentence `Run npx skills add cdierkens/skills for a project install or npx skills add -g cdierkens/skills for a global install.` and exact project-scope sentence with escaped command; assert new copy/link/scope/telemetry phrases, `list rejects --no-telemetry`, `listing performs no audit request`, and aligned success check `skills-lock.json records source, commit, and content hash; global installs use -g and the CLI's global lock`.
- `docs/reports/manual-validation-skills-cli-install.md`:
  - Add explicit entry-type observation for default and `--copy` Claude Code single-target runs: `.claude/skills/limited-comments` is a real directory containing `SKILL.md` (not a symlink) in both runs; default printed `copy → Claude Code`, `Installed 1 skill`, and `✓ limited-comments (copied)` with lock lacking `installMode`, while `--copy` added `installMode: "copy"`. Note the bare multi-target run is the case that created canonical `.agents/skills/` copies plus `.claude/skills` symlinks.
  - Add observed scope behavior: with global skills only, `check --no-telemetry`/`update -y --no-telemetry` without `-g` auto-detect global; with project skills present they select project; `-p`/`-g` force scope; and `list --no-telemetry` exits 1 with `SKILLS_UNKNOWN_OPTION` so list runs without the flag.
  - Update scope limitations to state the above accurately.

## Data and interface shapes

No runtime data shapes change. Required exact documentation phrases:

- `Single-target explicit installs (-a opencode or -a claude-code) write copied files into that agent's directory by default.`
- `Multi-target or detected-agent installs create canonical copies under .agents/skills/ and symlink other target directories to them.`
- `Manage installed skills with npx skills list, npx skills check, npx skills update, and npx skills remove <skill>.`
- `list and remove default to project scope; add -g for global installs`
- `check and update auto-detect scope when no flag is given`
- `non-interactive runs use project scope when project skills exist and otherwise global`
- `interactive update prompts for scope`
- `npx skills check -p`, `npx skills check -g`, `npx skills update -p`, `npx skills update -g`
- `pass --no-telemetry to add, check, update, or remove`
- `list rejects --no-telemetry`
- `listing performs no audit request`
- `use the environment variables or omit the flag for list`
- FAQ success check: `Success check: npx skills list shows installed skills, and project skills-lock.json records source, commit, and content hash; global installs use -g and the CLI's global lock.`
- Reference add meaning: `Install shipped skills without cloning this repo. Add -g for global, -a <agent> for a target, --skill <name> for a subset, --list to preview, or --copy to force copied files at every target. Single-target explicit installs copy files into that agent's directory by default; multi-target or detected-agent installs create canonical .agents/skills/ copies and symlink other target directories.`
- Reference check meaning: `Check installed skills for upstream updates and local changes. Auto-detects project when project skills exist, otherwise global; use -p or -g to force scope.`
- Reference update meaning: `Update installed skills from tracked sources. Auto-detects project when project skills exist, otherwise global in non-interactive runs; interactive update prompts for scope; use -p or -g to force scope.`

## Test cases

1. **README boundary/scope/telemetry/copy assertions.** Update `documents direct skills CLI installation before local development` in `src/core/readme.test.ts`:
   - Assert exact code-block line boundaries for all three bare add commands and exact bare lifecycle sentence; assert new copy/link, scope auto-detect/`-p`/`-g`, telemetry qualification, and retained `-y`/listing/R16 validation phrases against the stripped direct slice.
   - Fails before implementation because the copy/link, scope, and telemetry qualification phrases are absent and exact sentences do not match old wording.

2. **Getting Started boundary and copy/scope/telemetry assertions.** Update the Getting Started test in `src/core/docs-site.test.ts`:
   - Assert the exact three-line add code block, exact lifecycle sentence with escaped `<skill>`, all new scope/telemetry/copy phrases, and keep scoped four Success check bullets; assert the lowercase phrase `interactive update prompts for scope` (with any needed HTML escaping only).
   - Fails before implementation because HTML contains old copy/scope/telemetry wording.

3. **FAQ scoped exact sentences and aligned success check.** Update the FAQ test in `src/core/docs-site.test.ts`:
   - In `sectionFor(html, "How do I install skills without cloning?")`, assert exact add sentence, exact lifecycle sentence, new scope/telemetry/copy phrases, `list rejects --no-telemetry`, `listing performs no audit request`, and aligned success check; keep unique `R16 remains open for other harnesses` and existing harness assertions.
   - Fails before implementation because FAQ lacks the new exact lifecycle-scope wording, new copy/link and telemetry qualification phrases, and aligned success check; the exact add sentence and scoped R16 phrase already exist and are removal guards.

4. **Reference add/check/update meanings.** Update the Reference test to assert new full meanings for add/check/update (with escaped `&lt;agent&gt;`/`&lt;name&gt;` in add); list/remove meanings stay.
   - Fails before implementation because old add/check/update meanings lack the new default copy/link, auto-detect, and interactive-update wording.

5. **Manual validation evidence.** Update `docs/reports/manual-validation-skills-cli-install.md` with actual entry-type observations, auto-detect scope runs, and `list --no-telemetry` rejection; verify with `grep`/reading. No network in `pnpm check`.

6. **Existing tests and checks remain green.** Focused tests, docs build, `pnpm check`, catalog/validate/generated checks unchanged.

## Verification commands

- Focused: `pnpm exec vitest run src/core/readme.test.ts src/core/docs-site.test.ts`
- Docs build and gate: `pnpm docs:build`; `pnpm check`
- Manual QA in temporary HOME/project with `npx --yes skills@1.12.1` (clean env for seeded detection, `--no-telemetry` where supported):
  - Reconfirm default vs `--copy` `-a claude-code` entry type with `ls -ld`/`readlink`; record `copy → Claude Code` summary and lock `installMode` difference.
  - With global skills only and no project skills: run `check --no-telemetry` and `update -y --no-telemetry` without `-g`; confirm global output/scope; then with project skills confirm project selection and test `-p`/`-g` forcing where applicable.
  - Run `list --no-telemetry` once to confirm exit 1 and `SKILLS_UNKNOWN_OPTION`; keep list runs without that flag (`list -g --json`).
  - Re-run existing bare/default/global/copy/lifecycle/listing commands as needed to refresh validation record.

## Docs and generated updates

- Update README, Getting Started, FAQ, Reference meanings, README/docs-site tests, and manual validation report; no TODO change needed beyond review-1 date already applied.
- No generated catalog, skill, eval, package, config, or workflow changes.

## Rollback and stop points

- Revert this review-fix commit if tests fail; original active review-1 spec status becomes `superseded` only after this revision passes challenge.
- Stop and route to `write-plan`/human if any M1-M5 fix would change approved plan behavior/scope or if observed CLI behavior contradicts documented facts beyond wording.
- Stop before release deploy without explicit release approval/credentials.

## Open gaps

None.
