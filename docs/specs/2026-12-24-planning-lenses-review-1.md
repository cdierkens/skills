---
title: Planning lenses review fixes
status: active
date: 2026-12-24
Supersedes: docs/specs/2026-12-23-planning-lenses.md
---

# Planning lenses review fixes

## Source

- Ticket: GitHub issue [#55](https://github.com/cdierkens/skills/issues/55)
- Plan: `docs/plans/2026-12-23-planning-lenses.md`
- Prior spec: `docs/specs/2026-12-23-planning-lenses.md`
- Review findings: `docs/reports/review-change-planning-lenses-round-1.report.json` (S1 and T2)

## Change summary

Address accepted review findings S1 and T2 within the approved plan behavior and scope. No new human approval is needed for initial spec because these are review fixes inside approved plan behavior and scope; this revision still passes the spec challenge before becoming active.

- S1: clarify in the data planning lens that applied migrations and applied data are immutable history and changes require new migration slices.
- T2: move the planning-lenses sentence to the end of the home page planning paragraph to match the approved spec wording, and strengthen the site test to assert the exact paragraph and ending.

## Code touchpoints

- Update `skills/sdlc/write-plan/references/lens-data.md` rule sentence. Replace:
  `Reuse an existing schema, migration, repository or store, or extend a close one, before adding a shared piece. Propose a new shared piece only when the change needs it or repo conventions require it, with the reason recorded.`
  with these exact sentences:
  `Reuse an existing schema, repository or store, or extend a close one, before adding a shared piece. Inspect existing migrations for current schema and conventions, but never edit or reuse an applied migration: treat applied migrations and applied data as immutable history and schedule any schema or data change as a new migration slice with compatibility, backfill, validation, rollback, verification, and docs updates. Propose a new shared piece only when the change needs it or repo conventions require it, with the reason recorded.`
- Update `site/src/pages/home.ts:76` planning paragraph so the exact sentence `Task-surface planning lenses for UI, API, and data inspect existing pieces with paths and turn missing shared ones into early slices, or record None with a reason.` is the final sentence of that paragraph, after `Specs are mechanical code-change plans, and implementation writes failing tests from the spec first.` The full rendered paragraph becomes:
  `Planning uses design-tree grilling rounds with recommended answers and writes glossary terms and qualifying ADRs during the session. Specs are mechanical code-change plans, and implementation writes failing tests from the spec first. Task-surface planning lenses for UI, API, and data inspect existing pieces with paths and turn missing shared ones into early slices, or record None with a reason.`
- Update `evals/write-plan/scenarios.json`: append write-plan scenario `applied-migrations-are-immutable` with exact fields in Data and interface shapes.
- Update `src/core/right-size.test.ts`: replace the old data-lens reuse sentence assertion with exact assertions for all three data-lens rule sentences: `Reuse an existing schema, repository or store, or extend a close one, before adding a shared piece.`, `Inspect existing migrations for current schema and conventions, but never edit or reuse an applied migration: treat applied migrations and applied data as immutable history and schedule any schema or data change as a new migration slice with compatibility, backfill, validation, rollback, verification, and docs updates.`, and `Propose a new shared piece only when the change needs it or repo conventions require it, with the reason recorded.` Update the docs-site assertion per Test case 3 in `src/core/docs-site.test.ts`.
- Update `src/core/sdlc-traceability.test.ts`: add `"never edit or reuse an applied migration"` to the `lens-data.md` skill phrase list and add the new write-plan eval rubric pairs for `applied-migrations-are-immutable` to the `plan-lenses-reuse-and-checker` clause.
- Update `src/core/docs-site.test.ts`: replace the home-page `toContain` sentence assertion with an assertion that the full paragraph from Code touchpoints appears in `index.html` and that the planning-lenses sentence is followed by `</p>`.

## Data and interface shapes

No runtime types, schemas, CLI interfaces, report schema fields, or storage shapes change. The write-plan scenario addition follows `ScenarioFileSchema` with unique scenario and rubric ids, non-empty title/prompt/rubric/description/tags:

- Scenario in `evals/write-plan/scenarios.json`:
  - `id: "applied-migrations-are-immutable"`, `skill: "write-plan"`, `title: "Plan around immutable applied migrations"`, `prompt: "Plan a data change that alters a column in a table with applied migrations."`, `tags: ["edge-case", "planning-lens"]`
  - Rubric:
    - `records-new-migration`: `Schedules the schema change as a new migration slice instead of editing or reusing an applied migration.`
    - `covers-data-safety`: `Includes compatibility, backfill, validation, rollback, verification, and docs updates for the new migration slice.`
    - `cites-history`: `Cites applied migrations only as history and schema conventions.`

## Test cases

1. **Data lens immutability wording.** In `src/core/right-size.test.ts`, remove the old combined reuse sentence assertion and assert all three exact data-lens rule sentences from Code touchpoints: `Reuse an existing schema, repository or store, or extend a close one, before adding a shared piece.`, `Inspect existing migrations for current schema and conventions, but never edit or reuse an applied migration: treat applied migrations and applied data as immutable history and schedule any schema or data change as a new migration slice with compatibility, backfill, validation, rollback, verification, and docs updates.`, and `Propose a new shared piece only when the change needs it or repo conventions require it, with the reason recorded.` Traceability adds `"never edit or reuse an applied migration"` to the lens-data reference assertion. Fails before the revision because the old wording lacks applied-migration immutability guidance and the combined old assertion does not match all three new sentences.

2. **Applied migration eval scenario.** Add scenario `applied-migrations-are-immutable` with the exact Data and interface shapes fields and rubric ids in `evals/write-plan/scenarios.json`, and add traceability `evalRubrics` pairs for all three rubric ids in `plan-lenses-reuse-and-checker`. Extend `validates new planning lens eval scenarios` in `src/core/right-size.test.ts` to include the new scenario id and enforce non-empty tags, rubric ids, and descriptions. Fails before implementation because the scenario is absent.

3. **Home paragraph exact full copy.** Update `site/src/pages/home.ts` to the full paragraph in Code touchpoints. In `src/core/docs-site.test.ts`, assert `index.html` contains the full exact paragraph string and the exact ending substring `Task-surface planning lenses for UI, API, and data inspect existing pieces with paths and turn missing shared ones into early slices, or record None with a reason.</p>`. Fails before implementation because the current paragraph places the lens sentence before the Specs sentence and does not end with it.

4. **Existing exact contracts unchanged.** Existing planning lens assertions in `src/core/right-size.test.ts`, `src/core/sdlc-traceability.test.ts`, and `src/core/docs-site.test.ts` remain except the two updated assertions above. `review-change` stays unchanged; no new skill ids or runtime code.

## Verification commands

- `pnpm dev validate` reports `Validated 15 skill(s), 0 draft(s), 4 deprecated.` with no issues.
- `pnpm dev catalog --write` produces no unexpected catalog drift, and `pnpm dev catalog --check` reports catalog up to date with 15 skills.
- `pnpm test` passes all Vitest files and ESLint rule tests.
- `pnpm run typecheck:site` passes.
- `pnpm docs:build` succeeds.
- `pnpm check` passes including generated freshness after committing the changes.

## Docs and generated updates

- Update `skills/sdlc/write-plan/references/lens-data.md`, `site/src/pages/home.ts`, `evals/write-plan/scenarios.json`, `src/core/right-size.test.ts`, `src/core/docs-site.test.ts`, and `src/core/sdlc-traceability.test.ts`.
- No changes to `GLOSSARY.md`, `docs/SDLC.md`, README, other lens references, challenge-artifact checklist, generated catalog descriptions, review-change, or site generated catalog expected.
- Live deploy remains deferred to release-change.

## Rollback and stop points

- Revert the revision files and rerun affected tests; restore old data-lens sentence and home paragraph only if review changes are abandoned.
- Stop and route back to `write-plan` if the S1 wording change requires behavior or scope beyond clarifying applied migrations are immutable and new migration slices, or if T2 placement conflicts with other site copy.
- Stop if spec challenge finds a gap or low confidence; do not implement before the revision becomes active.

## Open gaps

None.
