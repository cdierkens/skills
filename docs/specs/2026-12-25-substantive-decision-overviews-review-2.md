---
title: Substantive decision overviews review 2 fixes
status: superseded
date: 2026-12-25
Supersedes: docs/specs/2026-12-25-substantive-decision-overviews-review-1.md
---

# Substantive decision overviews review 2 fixes

## Source

- Ticket: https://github.com/cdierkens/skills/issues/63
- Plan: `docs/plans/2026-12-25-substantive-decision-overviews.md`
- Prior active spec: `docs/specs/2026-12-25-substantive-decision-overviews-review-1.md`
- Review round 2: `docs/reports/review-change-substantive-decision-overviews-round-2.report.json` (accepted findings R2-T1 low/fix merged with duplicate R2-A1, R2-A2 medium/fix)

## Change summary

Address the two accepted round 2 review findings inside approved plan scope with no behavior or scope change:

- **R2-T1 merged with R2-A1:** Make the traceability test assert the exact, non-empty `substantive-overview` rubric description inside each declared gate decision scenario block, not once per file. This closes the gap where weakening one scenario's rubric description hides behind another exact copy in the same eval file.
- **R2-A2:** Add the canonical `substantive-overview` rubric to the two compact-path approval scenarios `write-plan/compact-clear-ticket` and `write-spec/compact-spec-clear-ticket` and include both scenario ids in `gateDecisionScenarios`.

No changes to the approved contract wording, plan scope, ReportSchema version 1, runtime code, scripts, bundles, catalogs, or documentation outside spec/ticket/report records.

## Code touchpoints

- **Eval scenario rubrics (R2-A2):**
  - In `evals/write-plan/scenarios.json`, add this rubric object to scenario `compact-clear-ticket`:
    `{"id": "substantive-overview", "description": "Presents a substantive decision overview with the situation, what it does with named causes and decisions, tradeoffs and risks, recommendation and options with costs, check coverage, an explicit read-depth line, consequences, artifact-first links, and the exact question and reply choices; a label-only template or a score without coverage fails."}`
  - In `evals/write-spec/scenarios.json`, add the same rubric object to scenario `compact-spec-clear-ticket`.
  - Do not add duplicate `substantive-overview` rubrics to scenarios that already have one.

- **Traceability tests in `src/core/sdlc-traceability.test.ts` (R2-T1):**
  - Add a scenario-block helper reusing the same extraction as `hasRubric`: find the scenario `"id"` marker, take the text until the next `\n {4}\{\n {6}"id": "` scenario start, and return an empty string when the scenario marker is missing. Example shape: `scenarioBlock(skill: string, scenarioId: string): string`.
  - Add a `hasRubricWithDescription(skill, scenarioId, rubricId, description)` helper that returns true only when that scenario block contains both `"id": "<rubricId>"` and `"description": "<description>"` for the exact canonical description.
  - Add `["write-plan", "compact-clear-ticket"]` and `["write-spec", "compact-spec-clear-ticket"]` to `gateDecisionScenarios` so the table has 30 entries.
  - Replace both tests `defines the substantive overview rubric on every gate skill primary scenario` and `requires the substantive-overview rubric on every gate decision scenario` with one test `requires the exact substantive-overview rubric on every gate decision scenario` that iterates all 30 `gateDecisionScenarios` entries, asserts `hasRubricWithDescription(skill, scenarioId, "substantive-overview", canonicalDescription)` is true, and asserts the scenario block contains exactly one occurrence of `"id": "substantive-overview"` (for example `const block = scenarioBlock(skill, scenarioId); expect(block.split('"id": "substantive-overview"').length - 1).toBe(1)`). Keep a non-empty assertion on `canonicalDescription` (`expect(canonicalDescription.length).toBeGreaterThan(0)`).
  - Keep `hasRubric` and all existing clause assertions unchanged for other rubric ids.
  - Keep all existing decision overview contract tests unchanged: all six stop-test item strings, the nine cue assertions, shared docs/skill parts-and-stop-test slice equality, full skill-block equality, old inline wording absence, and Done-when assertions.

- **Spec and ticket records:**
  - After this review-2 spec passes the spec challenge and becomes active, update only the frontmatter `status:` of `docs/specs/2026-12-25-substantive-decision-overviews-review-1.md` to `superseded`; leave its body unchanged.
  - Ticket #63 Gate record: append the review-2 spec link, its challenge report link, and the review-fix implementation report link when they exist; do not change unrelated ticket state.

## Data and interface shapes

No data, API, schema, migration, report contract, or catalog shape changes. `ReportSchema` version 1 and `ScenarioFileSchema` version 1 stay unchanged. Added rubric objects use existing `id` and `description` string fields.

## Test cases

1. **Per-scenario exact description is pinned (R2-T1).** The traceability test extracts each declared scenario block and asserts both `"id": "substantive-overview"` and the exact canonical `"description"` inside that block for all 30 `gateDecisionScenarios` entries. The old file-wide test stays green when one scenario's description is weakened while another scenario retains the canonical text; the new per-scenario assertion catches that drift and also fails now for the two compact scenarios lacking the rubric.
2. **Compact plan approval scenario has the rubric (R2-A2).** `evals/write-plan/scenarios.json` scenario `compact-clear-ticket` contains `substantive-overview` with the canonical description and is listed in `gateDecisionScenarios`. This fails before the eval edit because the scenario has only `compact-plan` and `full-check`.
3. **Compact spec approval scenario has the rubric (R2-A2).** `evals/write-spec/scenarios.json` scenario `compact-spec-clear-ticket` contains `substantive-overview` with the canonical description and is listed in `gateDecisionScenarios`. This fails before the eval edit because the scenario has only `minimum-sections` and `full-check-approval`.
4. **All 30 gate scenarios have exact descriptions.** Every existing `substantive-overview` rubric across discover, write-plan, write-spec, implement-ticket, review-change, verify-change, release-change, production-follow-up, and challenge-artifact is checked per scenario; one empty or weak description fails.
5. **No duplicate rubric ids per scenario.** The per-scenario test asserts exactly one `"id": "substantive-overview"` occurrence in each of the 30 scenario blocks, so a duplicated `substantive-overview` rubric in any declared scenario fails the test. Both compact target scenarios have no existing `substantive-overview` before the edit.
6. **Eval files still decode.** The existing `validates every eval scenario file` test decodes all `evals/*/scenarios.json` with `ScenarioFileSchema` version 1; the two added rubric objects stay valid.
7. **Existing traceability coverage stays green.** Clause assertions, all six stop-test items, nine cues, docs/skill block equality, old-wording absence, and Done-when tests remain unchanged and pass.

## Verification commands

- `pnpm exec vitest run src/core/sdlc-traceability.test.ts src/core/right-size.test.ts src/core/readme.test.ts src/core/docs-site.test.ts`: targeted tests pass after fixes.
- `pnpm test`: all 28 test files pass, 362 tests plus the eslint rule test.
- `pnpm dev validate`: prints `Validated 15 skill(s), 0 draft(s), 4 deprecated.`
- `pnpm dev catalog --check`: `Catalog is up to date (15 skill(s)).`
- `pnpm run typecheck:site`: exits 0.
- `pnpm docs:build`: exits 0.
- `pnpm check`: all checks pass on the committed review-fix checkpoint; rerun after commit so `check:generated` sees no uncommitted skill edits.

## Docs and generated updates

- `evals/write-plan/scenarios.json`, `evals/write-spec/scenarios.json`, `src/core/sdlc-traceability.test.ts`.
- `docs/specs/2026-12-25-substantive-decision-overviews-review-1.md` frontmatter status to `superseded` after this revision passes the challenge and becomes active.
- Ticket #63 Gate record links for review-2 spec, challenge report, and review-fix implementation report. The review round 3 record is owned by the later `review-change` stage.
- No README, workflow page, ADR, glossary, skill instructions, generated catalogs, bundles, scripts, migrations, or ReportSchema files change.

## Rollback and stop points

Revert the two eval edits and the traceability test helper/test changes together and restore review-1 as active if this revision is withdrawn. Stop and route back to planning if any additional gate scenario needs a behavior or scope decision, if adding the rubrics to the compact scenarios breaks an unrelated contract, or if a per-scenario description assertion fails against existing scenario JSON structure beyond the two named compact scenarios. The Slice 4 manual dry runs remain required in validation before release.

## Open gaps

None.
