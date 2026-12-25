---
title: Substantive decision overviews review 1 fixes
status: superseded
date: 2026-12-25
Supersedes: docs/specs/2026-12-25-substantive-decision-overviews.md
---

# Substantive decision overviews review 1 fixes

## Source

- Ticket: https://github.com/cdierkens/skills/issues/63
- Plan: `docs/plans/2026-12-25-substantive-decision-overviews.md`
- Prior active spec: `docs/specs/2026-12-25-substantive-decision-overviews.md`
- Review round 1: `docs/reports/review-change-substantive-decision-overviews-round-1.report.json` (accepted findings B1 high/block, B2 medium/fix, A1 medium/fix merged with T2, T1 low/fix; rejected B3)

## Change summary

Address the accepted review findings within the approved plan with no behavior or scope expansion:

- **B1:** Rebase branch `feat/63-substantive-decision-overviews` onto current `origin/main` (fetched tip at or after `8abad09`, which added automatic ticket worktrees and cleanup in #64; latest check observed `ea94b2a` with the same conflict set and ADR list). Resolve conflicts in `docs/SDLC.md`, `src/core/right-size.test.ts`, and `src/core/sdlc-traceability.test.ts` by keeping both main's worktree lifecycle changes and this branch's decision overview contract. Renumber `docs/adr/0021-substantive-decision-overviews.md` to `docs/adr/0022-substantive-decision-overviews.md` and update all live links and assertions. Change main's `Last updated: 2026-12-24` assertions to `2026-12-25`.
- **B2:** Add the `substantive-overview` rubric to all remaining gate decision scenarios and update the remaining bare `decision overview` rubric descriptions to say `substantive decision overview`.
- **A1 merged with T2:** Strengthen traceability tests so every stop-test item is asserted, every per-gate cue is pinned, the full skill decision overview block (opening paragraph through stop-test item 6) is identical across all nine gate skills, and the required parts-plus-stop-test slice is identical across `docs/SDLC.md` and all nine gate skills.
- **T1:** Extend the negative test so old inline overview wording is absent from all nine gate skills, not just bold labels.

No changes to the approved contract wording, plan scope, ReportSchema version 1, runtime code, scripts, bundles, or catalog entries. Rejected finding B3 (Slice 4 manual dry runs) stays owned by validation and is not part of this review-fix revision.

## Code touchpoints

- **Rebase and conflict resolution for B1:**
  - Fetch and rebase onto current `origin/main` (tip at or after `8abad09`). Resolve the three expected conflicts:
  - `docs/SDLC.md`: keep main's worktree lifecycle `### Work mechanics` text and its two added worktree sentences after that paragraph (`Never run global pnpm dev link from a worktree...` and `Release cleanup runs from the main checkout...`), keep this branch's new `### Decision overviews` section, and set line 4 to `Last updated: 2026-12-25`.
  - `src/core/right-size.test.ts`: keep main's added worktree lifecycle test and other main changes, keep this branch's `documents the substantive decision overview contract` test and eval decode test, update every `Last updated: 2026-12-24` assertion to `Last updated: 2026-12-25` (two occurrences: the existing planning-lenses test and main's worktree lifecycle test).
  - `src/core/sdlc-traceability.test.ts`: keep main's added setup-repo evalRubrics and setupSkill assertions in the release contract clause, keep this branch's decision overview clauses and tests, and set the planning-lenses date assertion to `Last updated: 2026-12-25`.
  - Keep any other auto-merged main changes, including `AGENTS.md`, `GLOSSARY.md` ticket worktree and Worktree include terms, `docs/PLAN.md`, `skills/bootstrap/setup-repo/SKILL.md`, skill worktree sections, worktree scripts, and tests.

- **Renumber ADR references for B1:**
  - Rename `docs/adr/0021-substantive-decision-overviews.md` to `docs/adr/0022-substantive-decision-overviews.md`. Change the H1 to `# 0022 Substantive decision overviews at human gates`; keep `Status: accepted`, `Date: 2026-12-25`, and `Supersedes in part: [0019](0019-personal-sdlc-with-grilling-lenses-and-confidence.md)`.
  - `docs/adr/0019-personal-sdlc-with-grilling-lenses-and-confidence.md:3`: set the status line to `Status: accepted; decision-overview portion superseded by [0022](0022-substantive-decision-overviews.md)`.
  - In `README.md`, in the sentence `See [docs/SDLC.md](docs/SDLC.md), [ADR 0019](docs/adr/0019-personal-sdlc-with-grilling-lenses-and-confidence.md), and [ADR 0021](docs/adr/0021-substantive-decision-overviews.md).`, change the ADR link to `[ADR 0022](docs/adr/0022-substantive-decision-overviews.md)`. Do not anchor this edit to a line number because the rebase shifts README lines.
  - `site/src/pages/workflow.ts`: change the added ADR link to `githubDocUrl("docs/adr/0022-substantive-decision-overviews.md")` with children `ADR 0022: Substantive decision overviews at human gates`.
  - In `TODO.md` row 23, change the row ending `See ADR 0021. |` to `See ADR 0022. |`; also update `Last updated` to `2026-12-25` if the rebase kept it at an older value.
  - `src/core/docs-site.test.ts`: change the expected text to `"ADR 0022: Substantive decision overviews at human gates"` and the href to `href="${repositoryUrl}/blob/${siteConfig.repositoryBranch}/docs/adr/0022-substantive-decision-overviews.md"`.
  - `src/core/readme.test.ts`: change the link assertion to `[ADR 0022](docs/adr/0022-substantive-decision-overviews.md)`.
  - `src/core/right-size.test.ts`: read `docs/adr/0022-substantive-decision-overviews.md`, assert it contains `Status: accepted` and `Supersedes in part: [0019](0019-personal-sdlc-with-grilling-lenses-and-confidence.md)`, assert ADR 0019 contains `Status: accepted; decision-overview portion superseded by [0022](0022-substantive-decision-overviews.md)`, and assert `TODO.md` contains `See ADR 0022. |`.
  - Leave `docs/adr/0021-automatic-ticket-worktrees.md`, the active plan body, the prior active spec body, and historical reports unchanged; their ADR 0021 references are historical. Update `docs/specs/2026-12-25-substantive-decision-overviews.md` only at its frontmatter status to `superseded` after this revision passes the spec challenge and becomes active.

- **B2 eval scenario rubrics:**
  - In the nine gate scenario files, update remaining bare `decision overview` descriptions so they say `substantive decision overview`: replace `"plan gap and decision overview"` with `"plan gap and substantive decision overview"`, `"a decision overview for retry"` with `"a substantive decision overview for retry"`, `"with a decision overview rather than closing"` with `"with a substantive decision overview rather than closing"`, and `"required and a decision overview."` with `"required and a substantive decision overview."`.
  - Add the exact `substantive-overview` rubric object (`"id": "substantive-overview"` and the same description as in the prior spec: `Presents a substantive decision overview with the situation, what it does with named causes and decisions, tradeoffs and risks, recommendation and options with costs, check coverage, an explicit read-depth line, consequences, artifact-first links, and the exact question and reply choices; a label-only template or a score without coverage fails.`) to every scenario in this table that does not already have it:
    - `evals/discover/scenarios.json`: `ranked-discovery-decision` (present), add to `discovery-low-confidence-escalates`, `discovery-revise-cap`.
    - `evals/write-plan/scenarios.json`: `confidence-check-and-plan-approval` (present), add to `low-confidence-escalates`, `declined-human-decision`, `plan-revise-cap`.
    - `evals/write-spec/scenarios.json`: `spec-approval-separate` (present), add to `spec-gap-routes-back`, `spec-low-confidence-escalates`, `spec-revise-cap`.
    - `evals/implement-ticket/scenarios.json`: `spec-conflict-stops` (present).
    - `evals/review-change/scenarios.json`: `fix-loop-cap` (present), add to `low-confidence-escalates`.
    - `evals/verify-change/scenarios.json`: `manual-qa-in-ticket` (present), add to `missing-audit-escalates`.
    - `evals/release-change/scenarios.json`: `release-readiness-and-approval` (present), add to `missing-contract-blocks`, `readiness-low-confidence-escalates`, `incomplete-contract-missing-follow-up-window`, `failed-action-stops`, `missing-prerequisite-review-blocked`.
    - `evals/production-follow-up/scenarios.json`: `production-issue-opens-linked-ticket` (present), add to `risk-acceptance-closes`, `low-confidence-or-missing-audit-blocks`, `closure-readback-open-blocks`.
    - `evals/challenge-artifact/scenarios.json`: `low-confidence-escalates` (present), add to `revise-round-cap`.

- **A1 and T2 traceability tests in `src/core/sdlc-traceability.test.ts`:**
  - Extend `decisionOverviewParts` with the missing stop-test item lines 1 through 4 and 6 from the shared block: `A reader who has not opened the artifact can state the problem, the change, the main tradeoff, and the main risk.`, `The brief says whether at-a-glance is enough or which sections to open, and why.`, `Causes and decisions are named instead of referred to as "the root causes" or "the decisions you made".`, `The check line says what was verified and what was not. A score alone fails.`, `It ends with the exact question and reply choices, leaves out pasted artifact bodies, and uses no report fields, check ids, schema, or gate jargon.`. Item 5 (`A filled template with the right labels but without those facts fails.`) is already at `src/core/sdlc-traceability.test.ts:66`; keep it once in the array.
  - Add a `gateOverviewCues` table of the nine exact cue sentences from the skills:
    - discover: `For the selection gate, **What it does** is the top candidate's outcome and evidence, and **Check** is the discovery challenge coverage.`
    - write-plan: `For plan approval, **What it does** is the plan's behavior, slices, and tradeoffs, and **Check** is the plan challenge coverage.`
    - write-spec: `For spec approval, **What it does** is the exact code touchpoints, tests, and verification commands, and **Check** is the spec challenge coverage.`
    - implement-ticket: `For a spec conflict or missing product decision, **What it does** is what implementation was about to change and the blocked slice, and **Check** is the conflicting spec and code evidence.`
    - review-change: `For a review escalation, **What it does** is the review verdict, accepted findings, and fix direction, and **Check** is the lenses run, judge rejections, and confidence coverage.`
    - verify-change: `For manual QA or a validation gap, **What it does** is the validation evidence, failed or unrun criteria, and manual QA steps, and **Check** is the commands and criteria coverage.`
    - release-change: `For release approval, **What it does** is the exact merge, deploy, publish, flag, environment, and rollback effects, and **Check** is the release-readiness coverage.`
    - production-follow-up: `For a production decision or risk acceptance, **What it does** is the follow-up evidence, remaining risk, and closure or rollback effect, and **Check** is the signals and follow-up window coverage.`
    - challenge-artifact: `For a challenge escalation, **What it does** is the verdict, findings, missing audits, and what would raise confidence, and **Check** is the checks run and evidence tested.`
  - Add a test `keeps the shared decision overview parts and stop test identical across docs and gate skills`: for `docs/SDLC.md` and each of the nine skill files, extract the slice from `Use these parts, in this order:` through the end of stop-test item 6 (`leaves out pasted artifact bodies, and uses no report fields, check ids, schema, or gate jargon.`) and assert every slice is non-empty and equal across all ten files. Also assert `docs/SDLC.md` contains the exact opening paragraph `A gate or escalation is a decision for a person, not a status report. Before asking, lead with a self-contained decision overview that a reader who has not opened the artifact can act on. Planning round questions stay compact: each question carries its context, the recommendation with its reason, and the tradeoff inline.`.
  - Add a test `keeps the full skill decision overview block identical across all nine gate skills`: for each of the nine skill files, extract the slice from `At every human stop` through the end of stop-test item 6 (`leaves out pasted artifact bodies, and uses no report fields, check ids, schema, or gate jargon.`) and assert every slice is non-empty and equal across all nine files. This pins the skill opening paragraph and lead-in wording in addition to the shared parts and stop test.
  - Add a test `pins every gate skill overview cue`: for each skill and exact cue in `gateOverviewCues`, assert the skill content contains the cue.
  - Add a `gateDecisionScenarios` table with the 28 scenario ids from the B2 table and add a test `requires the substantive-overview rubric on every gate decision scenario` that asserts `hasRubric(skill, scenarioId, "substantive-overview")` true for each one. Keep the existing exact-description test.
  - T1: in the `removes old overview wording from current docs and gate skills` test, in the per-skill loop also assert each gate skill does not contain `five-part decision overview`, `five-part overview`, `the choice, recommendation, options, consequences including what stays unchanged with no answer, and links`, `the choice, recommendation, options, consequences, and links`, or `choice, recommendation, options, consequences, and links`. In the gate scenario file loop also assert each gate scenario file does not contain `plan gap and decision overview`, `a decision overview for retry`, `with a decision overview rather than closing`, or `required and a decision overview.`.

- **Update `src/core/right-size.test.ts` for B1 and B2:**
  - Keep all main worktree lifecycle tests after rebase. Update both `Last updated: 2026-12-24` assertions to `Last updated: 2026-12-25` (one in the planning-lenses test, one in main's worktree lifecycle test).
  - Change the ADR path/strings in `documents the substantive decision overview contract` from ADR 0021 to ADR 0022 as listed above.
  - The traceability table covers the eval rubric checks; no additional right-size test change is needed.

## Data and interface shapes

No data, API, schema, migration, report contract, or catalog shape changes. `ReportSchema` version 1 and `ScenarioFileSchema` version 1 stay unchanged. Eval scenario files keep the same schema; the added `substantive-overview` rubric object uses existing `id` and `description` string fields.

## Test cases

1. **Shared contract body and skill blocks identical.** New traceability test extracts the slice from `Use these parts, in this order:` through stop-test item 6 in `docs/SDLC.md` and all nine gate skills and asserts all ten slices are non-empty and equal, and asserts `docs/SDLC.md` contains the exact opening paragraph. A second test extracts from `At every human stop` through stop-test item 6 across the nine gate skills and asserts all nine full blocks are non-empty and equal. Fails before this revision if any skill's opening paragraph, block, part definition, or stop-test item differs.
2. **All stop-test items pinned.** `decisionOverviewParts` assertions now include all six exact stop-test item lines; removing or weakening any item from docs or a skill fails the clause tests.
3. **All nine cues pinned.** New test asserts each gate skill contains its exact cue sentence from `gateOverviewCues`; deleting or rewording a cue fails.
4. **Every gate decision scenario requires the substantive rubric.** New test asserts `substantive-overview` exists in the 28 scenario ids listed above; the 19 newly added scenario entries fail before their eval edits.
5. **Old inline wording absent from every gate skill.** Negative test now asserts `five-part decision overview`, `five-part overview`, the old inline five-part phrase, and the old label-list phrases are absent from each of the nine gate skills; re-adding any old inline paragraph fails.
6. **ADR renumbering.** `right-size.test.ts` reads `docs/adr/0022-substantive-decision-overviews.md` and asserts `Status: accepted` and `Supersedes in part: [0019](...)`; asserts ADR 0019 status line `Status: accepted; decision-overview portion superseded by [0022](0022-substantive-decision-overviews.md)`; asserts `TODO.md` contains `See ADR 0022. |`. README, workflow, and docs-site tests assert ADR 0022 paths and labels. `pnpm test` fails if any live link still points at ADR 0021.
7. **Rebase preserves both contracts.** After rebase, `docs/SDLC.md` contains main's worktree lifecycle sentences and `Last updated: 2026-12-25`; `right-size.test.ts` still contains main's worktree lifecycle test; `sdlc-traceability.test.ts` still contains main's setup-repo release contract assertions; all new decision-overview tests pass.
8. **All eval files decode.** The existing `validates every eval scenario file` test still decodes every `evals/*/scenarios.json` with `ScenarioFileSchema`; rubric additions keep files valid.
9. **Weak rubric descriptions updated.** `evals/write-spec/scenarios.json` no longer contains `plan gap and decision overview`; `evals/release-change/scenarios.json` no longer contains `a decision overview for retry`; `evals/production-follow-up/scenarios.json` no longer contains `with a decision overview rather than closing`; `evals/challenge-artifact/scenarios.json` no longer contains `required and a decision overview.`. New `substantive-overview` rubrics cover all 28 gate decision scenarios.

## Verification commands

- `git status --short --branch` after rebase: branch based on current `origin/main`, no conflict markers or unstaged changes after commit.
- `pnpm test`: all Vitest files pass, including updated traceability, right-size, readme, docs-site tests, and all eval decode tests, plus eslint rule test.
- `pnpm dev validate`: prints `Validated 15 skill(s), 0 draft(s), 4 deprecated.`
- `pnpm dev catalog --check`: `Catalog is up to date (15 skill(s)).`
- `pnpm run typecheck:site`: exits 0.
- `pnpm docs:build`: exits 0 and builds the workflow page with ADR 0022 link.
- `pnpm check`: all checks pass on the committed checkpoint.
- Repeat `pnpm check` after committing the rebased implementation so `check:generated` sees no uncommitted skill edits.

## Docs and generated updates

- Rename and update `docs/adr/0022-substantive-decision-overviews.md`, update `docs/adr/0019-personal-sdlc-with-grilling-lenses-and-confidence.md` status line, update `README.md`, `site/src/pages/workflow.ts`, `TODO.md`, `src/core/docs-site.test.ts`, `src/core/readme.test.ts`, `src/core/right-size.test.ts`.
- Update `src/core/sdlc-traceability.test.ts` tests and `src/core/right-size.test.ts` rebase conflict resolution.
- Update the 19 eval scenario entries listed under B2 in the nine gate `evals/*/scenarios.json` files.
- Update `docs/specs/2026-12-25-substantive-decision-overviews.md` frontmatter status to `superseded` only after this revision passes the spec challenge and becomes `active`.
- Ticket #63 Gate record: update the ADR path from `docs/adr/0021-substantive-decision-overviews.md` to `docs/adr/0022-substantive-decision-overviews.md`, link this review-fix spec at `docs/specs/2026-12-25-substantive-decision-overviews-review-1.md`, and link its challenge report. The write-spec activation and implement handoff own this tracker update; do not change any other ticket state.
- Rebase brings in main's worktree lifecycle files and tests; keep them unchanged except the conflict resolutions listed above.
- No generated catalogs, bundles, scripts, migrations, or ReportSchema files change. No historical plan, report, or earlier dated spec body is rewritten.

## Rollback and stop points

Revert this revision's changes in the listed files and restore the prior spec as active if the revision is withdrawn. Stop and route to planning if the rebase requires rewriting an active dated record body, if main's worktree lifecycle and this contract cannot both be preserved with mechanical conflict resolution, if ADR 0022 collides again on a newer main, or if any accepted finding cannot be fixed inside the approved plan scope. The Slice 4 manual dry runs remain required in validation before release.

## Open gaps

None.
