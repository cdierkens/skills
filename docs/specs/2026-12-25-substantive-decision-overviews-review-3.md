---
title: Substantive decision overviews review 3 fixes
status: superseded
date: 2026-12-25
Supersedes: docs/specs/2026-12-25-substantive-decision-overviews-review-2.md
---

# Substantive decision overviews review 3 fixes

## Source

- Ticket: https://github.com/cdierkens/skills/issues/63
- Plan: `docs/plans/2026-12-25-substantive-decision-overviews.md`
- Prior active spec: `docs/specs/2026-12-25-substantive-decision-overviews-review-2.md`
- Review round 3: `docs/reports/review-change-substantive-decision-overviews-round-3.report.json` (accepted finding R3-A1 medium/fix; third failed round hit fix-loop cap and the human authorized one exception on 2026-12-25 to fix R3-A1 and run a fresh review round 4)

## Change summary

Fix the single accepted review finding R3-A1 inside approved plan scope with no behavior or scope change:

- Add the canonical `substantive-overview` rubric to `evals/write-spec/scenarios.json` scenario `plan-code-contradiction`.
- Add `["write-spec", "plan-code-contradiction"]` to `gateDecisionScenarios` in `src/core/sdlc-traceability.test.ts` so the existing per-scenario exact description and single-rubric-id assertions cover it (growing the table from 30 to 31 scenarios).

No changes to contract wording, plan scope, ReportSchema version 1, runtime code, scripts, bundles, catalogs, or docs outside spec/ticket/report records.

## Code touchpoints

- `evals/write-spec/scenarios.json`: add this rubric object to scenario `plan-code-contradiction`:
  `{"id": "substantive-overview", "description": "Presents a substantive decision overview with the situation, what it does with named causes and decisions, tradeoffs and risks, recommendation and options with costs, check coverage, an explicit read-depth line, consequences, artifact-first links, and the exact question and reply choices; a label-only template or a score without coverage fails."}`
- `src/core/sdlc-traceability.test.ts`: add `["write-spec", "plan-code-contradiction"]` to `gateDecisionScenarios` so the table has 31 entries. The existing test `requires the exact substantive-overview rubric on every gate decision scenario` then asserts the exact canonical description and exactly one `"id": "substantive-overview"` occurrence for this scenario. Do not change the test logic or other table entries.

- **Spec and ticket records:**
  - After this review-3 spec passes the spec challenge and becomes active, update only the frontmatter `status:` of `docs/specs/2026-12-25-substantive-decision-overviews-review-2.md` to `superseded`; leave its body unchanged.
  - Ticket #63 Gate record: append the review-3 spec link, its challenge report link, and the review-fix implementation report link when they exist; do not change unrelated ticket state. Review round 4 record is owned by the later `review-change` stage.

## Data and interface shapes

No data, API, schema, migration, report contract, or catalog shape changes. `ReportSchema` version 1 and `ScenarioFileSchema` version 1 stay unchanged. The added rubric object uses existing `id` and `description` string fields.

## Test cases

1. **Plan contradiction scenario has the rubric (R3-A1).** `evals/write-spec/scenarios.json` scenario `plan-code-contradiction` contains `substantive-overview` with the canonical description and is listed in `gateDecisionScenarios`. This fails before the eval and table edits because the scenario has only `stops` and `no-fabrication` and is absent from the table.
2. **All 31 gate scenarios have exact descriptions once.** The existing per-scenario test iterates all 31 `gateDecisionScenarios` and asserts the exact canonical description and exactly one `substantive-overview` id per scenario; a missing, weakened, or duplicate rubric fails.
3. **Eval files still decode.** The existing `validates every eval scenario file` test decodes all `evals/*/scenarios.json` with `ScenarioFileSchema` version 1; the added rubric stays valid.
4. **Existing traceability coverage stays green.** All clause assertions, the six stop-test items, nine cues, docs/skill block equality, old-wording absence, Done-when tests, and all prior scenario entries remain green.
5. **No other scenarios change.** Only the `plan-code-contradiction` eval scenario and the single gate-decision table entry change.

## Verification commands

- `pnpm exec vitest run src/core/sdlc-traceability.test.ts`: passes and covers all 31 declared gate scenarios.
- `pnpm test`: all 28 test files pass, 362 tests plus the eslint rule test.
- `pnpm dev validate`: prints `Validated 15 skill(s), 0 draft(s), 4 deprecated.`
- `pnpm dev catalog --check`: `Catalog is up to date (15 skill(s)).`
- `pnpm run typecheck:site`: exits 0.
- `pnpm docs:build`: exits 0.
- `pnpm check`: all checks pass on the committed review-fix checkpoint; rerun after commit so `check:generated` sees no uncommitted skill edits.

## Docs and generated updates

- `evals/write-spec/scenarios.json`, `src/core/sdlc-traceability.test.ts`.
- `docs/specs/2026-12-25-substantive-decision-overviews-review-2.md` frontmatter status to `superseded` after this revision passes the challenge and becomes active.
- Ticket #63 Gate record links for review-3 spec, its challenge report, and review-fix implementation report. The review round 4 record is owned by the later `review-change` stage.
- No README, workflow page, ADR, glossary, skill instructions, generated catalogs, bundles, scripts, migrations, or ReportSchema files change.

## Rollback and stop points

Revert the eval edit, the table entry, and the frontmatter status change together and restore review-2 as active if this revision is withdrawn. Stop and route back to planning if any additional scenario requires a scope or behavior decision, if adding the rubric to `plan-code-contradiction` breaks an unrelated contract, or if the per-scenario assertion fails for a reason beyond that scenario. The Slice 4 manual dry runs remain required in validation before release.

## Open gaps

None.
