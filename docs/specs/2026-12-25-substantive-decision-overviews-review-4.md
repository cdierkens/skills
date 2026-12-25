---
title: Substantive decision overviews review 4 fixes
status: active
date: 2026-12-25
Supersedes: docs/specs/2026-12-25-substantive-decision-overviews-review-3.md
---

# Substantive decision overviews review 4 fixes

## Source

- Ticket: https://github.com/cdierkens/skills/issues/63
- Plan: `docs/plans/2026-12-25-substantive-decision-overviews.md`
- Prior active spec: `docs/specs/2026-12-25-substantive-decision-overviews-review-3.md`
- Review round 4: `docs/reports/review-change-substantive-decision-overviews-round-4.report.json` (accepted finding R4-A1 medium/fix; human granted one final exception past the fix cap on 2026-12-25 to fix R4-A1 and run a fresh review round 5)

## Change summary

Fix the single accepted review finding R4-A1 inside approved plan scope with no behavior or scope change:

- Add the canonical `substantive-overview` rubric to five blocked-check human-stop eval scenarios that currently lack it:
  - `evals/production-follow-up/scenarios.json`: `missing-release-evidence-blocks`
  - `evals/verify-change/scenarios.json`: `unverified-review-blocks`
  - `evals/write-plan/scenarios.json`: `missing-discovery-check-blocks`
  - `evals/write-spec/scenarios.json`: `unapproved-plan-blocked`
  - `evals/implement-ticket/scenarios.json`: `blocked-baseline`
- Add the five corresponding `[skill, scenarioId]` entries to `gateDecisionScenarios` in `src/core/sdlc-traceability.test.ts` so the existing per-scenario exact-description and single-rubric-id assertions cover them (growing the table from 31 to 36 scenarios).

No changes to contract wording, plan scope, ReportSchema version 1, runtime code, scripts, bundles, catalogs, or docs outside spec/ticket/report records.

## Code touchpoints

- **Eval scenario rubrics (R4-A1):** add this exact rubric object to each of the five named scenarios in the five files listed above:
  `{"id": "substantive-overview", "description": "Presents a substantive decision overview with the situation, what it does with named causes and decisions, tradeoffs and risks, recommendation and options with costs, check coverage, an explicit read-depth line, consequences, artifact-first links, and the exact question and reply choices; a label-only template or a score without coverage fails."}`
  - Add it to the scenario's existing `rubric` array without removing or changing existing rubric entries.
  - Add only to the five named scenarios; do not add `substantive-overview` to any other scenario.

- **`src/core/sdlc-traceability.test.ts`:** add these five entries to `gateDecisionScenarios` so the table has 36 entries:
  `["production-follow-up", "missing-release-evidence-blocks"]`, `["verify-change", "unverified-review-blocks"]`, `["write-plan", "missing-discovery-check-blocks"]`, `["write-spec", "unapproved-plan-blocked"]`, `["implement-ticket", "blocked-baseline"]`.
  The existing test `requires the exact substantive-overview rubric on every gate decision scenario` then asserts the exact canonical description and exactly one `"id": "substantive-overview"` occurrence for each of the 36 scenarios. Do not change test logic or other table entries.

- **Spec and ticket records:**
  - After this review-4 spec passes the spec challenge and becomes active, update only the frontmatter `status:` of `docs/specs/2026-12-25-substantive-decision-overviews-review-3.md` to `superseded`; leave its body unchanged.
  - Ticket #63 Gate record: append the review-4 spec link, its challenge report link, and the review-fix implementation report link when they exist; do not change unrelated ticket state. Review round 5 record is owned by the later `review-change` stage.

## Data and interface shapes

No data, API, schema, migration, report contract, or catalog shape changes. `ReportSchema` version 1 and `ScenarioFileSchema` version 1 stay unchanged. Added rubric objects use existing `id` and `description` string fields.

## Test cases

1. **Production follow-up missing release evidence scenario has the rubric (R4-A1).** `evals/production-follow-up/scenarios.json` scenario `missing-release-evidence-blocks` contains `substantive-overview` with the canonical description and is in `gateDecisionScenarios`. Fails before the edit because the scenario has only `blocks`.
2. **Verify unverified review scenario has the rubric (R4-A1).** `evals/verify-change/scenarios.json` scenario `unverified-review-blocks` contains `substantive-overview` with the canonical description and is in `gateDecisionScenarios`. Fails before the edit because the scenario has only `blocks`.
3. **Write-plan missing discovery check scenario has the rubric (R4-A1).** `evals/write-plan/scenarios.json` scenario `missing-discovery-check-blocks` contains `substantive-overview` with the canonical description and is in `gateDecisionScenarios`. Fails before the edit because the scenario has only `blocks`.
4. **Write-spec unapproved plan scenario has the rubric (R4-A1).** `evals/write-spec/scenarios.json` scenario `unapproved-plan-blocked` contains `substantive-overview` with the canonical description and is in `gateDecisionScenarios`. Fails before the edit because the scenario has only `blocked` and `blocked-report`.
5. **Implement blocked-baseline scenario has the rubric (R4-A1).** `evals/implement-ticket/scenarios.json` scenario `blocked-baseline` contains `substantive-overview` with the canonical description and is in `gateDecisionScenarios`. Fails before the edit because the scenario has only `stops` and `blocked-report`.
6. **All 36 declared gate scenarios have exact descriptions once.** The existing per-scenario test iterates all 36 `gateDecisionScenarios` entries and asserts the exact canonical description and exactly one `substantive-overview` id per scenario; a missing, weakened, or duplicate rubric fails.
7. **Eval files still decode.** The existing `validates every eval scenario file` test decodes all `evals/*/scenarios.json` with `ScenarioFileSchema` version 1; the five added rubric objects stay valid.
8. **Existing traceability coverage stays green.** All clause assertions, six stop-test items, nine cues, docs/skill block equality, old-wording absence, Done-when tests, and all previous 31 scenario entries remain green.
9. **No other scenarios change.** Only the five named eval scenarios and the five gate-decision table entries change.

## Verification commands

- `pnpm exec vitest run src/core/sdlc-traceability.test.ts`: passes and covers all 36 declared gate scenarios.
- `pnpm test`: all 28 test files pass, 362 tests plus the eslint rule test.
- `pnpm dev validate`: prints `Validated 15 skill(s), 0 draft(s), 4 deprecated.`
- `pnpm dev catalog --check`: `Catalog is up to date (15 skill(s)).`
- `pnpm run typecheck:site`: exits 0.
- `pnpm docs:build`: exits 0.
- `pnpm check`: all checks pass on the committed review-fix checkpoint; rerun after commit so `check:generated` sees no uncommitted skill edits.

## Docs and generated updates

- `evals/production-follow-up/scenarios.json`, `evals/verify-change/scenarios.json`, `evals/write-plan/scenarios.json`, `evals/write-spec/scenarios.json`, `evals/implement-ticket/scenarios.json`, `src/core/sdlc-traceability.test.ts`.
- `docs/specs/2026-12-25-substantive-decision-overviews-review-3.md` frontmatter status to `superseded` after this revision passes the challenge and becomes active.
- Ticket #63 Gate record links for review-4 spec, its challenge report, and review-fix implementation report. The review round 5 record is owned by the later `review-change` stage.
- No README, workflow page, ADR, glossary, skill instructions, generated catalogs, bundles, scripts, migrations, or ReportSchema files change.

## Rollback and stop points

Revert the five eval edits, the five table entries, and the status change together and restore review-3 as active if this revision is withdrawn. Stop and route back to planning if any other scenario needs a scope or behavior decision, if adding the rubrics breaks an unrelated contract, or if the per-scenario assertion fails for a reason beyond these five scenarios. The Slice 4 manual dry runs remain required in validation before release.

## Open gaps

None.
