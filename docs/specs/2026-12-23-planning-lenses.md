---
title: Task-surface planning lenses with primitive-first reuse
status: superseded
date: 2026-12-23
---

# Task-surface planning lenses with primitive-first reuse

## Source

- Ticket: GitHub issue [#55](https://github.com/cdierkens/skills/issues/55), "skill: add task-surface planning lenses with primitive-first reuse".
- Plan: `docs/plans/2026-12-23-planning-lenses.md` (`status: active`, approved 2026-12-23 after challenge round 2 `pass` / `proceed` at confidence 87).
- Glossary and ADRs: `GLOSSARY.md` already contains the confirmed `Planning lens` term from planning and stays unchanged. No new ADR is required. ADR 0019 remains the accepted SDLC and lens decision record.

## Change summary

Add three planning lens references under `skills/sdlc/write-plan/references/`, update `write-plan` to select lenses and record a `## Planning lenses` section in every plan, and add the `plan-reuse` check to the `challenge-artifact` plan checklist. Update SDLC and site copy, regenerate the shipped catalog from the updated `write-plan` description, and add eval and test coverage for selection, reuse evidence, missing shared pieces, conflicting patterns, and checker failure and pass paths. No runtime code, skill scripts, new skill IDs, `review-change` changes, or report schema changes.

## Code touchpoints

- Create `skills/sdlc/write-plan/references/lens-ui.md` with heading `# UI planning lens` and these exact sentences:
  - `Select this lens when a change touches components, pages, forms, styling, client state, design tokens, or visual states.`
  - `Inspect the repository's existing UI inventory before proposing new pieces, and cite concrete paths.`
  - `Record reused pieces with paths and how the change uses or extends them, and map missing shared pieces to early slices with acceptance criteria, verification, and docs updates.`
  - `Include loading, empty, and error state expectations for affected UI.`
  - `Reuse an existing primitive or component, or extend a close one, before adding a shared piece. Propose a new shared piece only when the change needs it or repo conventions require it, with the reason recorded.`
  - `When existing patterns conflict, record the conflict with paths; if it is a real architecture or behavior tradeoff, ask the human, otherwise reuse the established dominant pattern and record why.`
  - `No Storybook, Figma, or specific component library is required.`
- Create `skills/sdlc/write-plan/references/lens-api.md` with heading `# API planning lens` and these exact sentences:
  - `Select this lens when a change touches routes, handlers, endpoints, request or response schemas, clients, contracts, or public interfaces.`
  - `Inspect existing routes, handlers, contracts, schemas, clients, and callers before proposing new pieces, and cite concrete paths.`
  - `Record reused pieces with paths and how the change uses or extends them, and map missing shared contracts, schemas, handler patterns, or clients to early slices with verification and docs updates.`
  - `Include compatibility or migration notes when existing contracts or callers change.`
  - `Reuse an existing contract, schema, handler pattern, or client, or extend a close one, before adding a shared piece. Propose a new shared piece only when the change needs it or repo conventions require it, with the reason recorded.`
  - `When existing patterns conflict, record the conflict with paths; if it is a real architecture or behavior tradeoff, ask the human, otherwise reuse the established dominant pattern and record why.`
  - `No specific API framework, transport, or schema library is required.`
- Create `skills/sdlc/write-plan/references/lens-data.md` with heading `# Data planning lens` and these exact sentences:
  - `Select this lens when a change touches database schemas, migrations, repositories or stores, persistence models, backfills, caches, queues, or data pipelines.`
  - `Inspect existing schemas, models, migrations, repositories or stores, read and write paths, and callers before proposing new pieces, and cite concrete paths.`
  - `Record reused pieces with paths and how the change uses or extends them, and map missing shared schemas, migrations, stores, or query helpers to early slices with validation, rollback, verification, and docs updates.`
  - `Include backfill and compatibility notes when existing data changes.`
  - `Reuse an existing schema, migration, repository or store, or extend a close one, before adding a shared piece. Propose a new shared piece only when the change needs it or repo conventions require it, with the reason recorded.`
  - `When existing patterns conflict, record the conflict with paths; if it is a real architecture or behavior tradeoff, ask the human, otherwise reuse the established dominant pattern and record why.`
  - `No specific database, storage engine, or migration tool is required.`
- Update `skills/sdlc/write-plan/SKILL.md`:
  - Frontmatter `description` becomes exactly: `Plan behavior and systems for one ticket through design-tree grilling rounds, select task-surface planning lenses for UI, API, and data to inventory existing pieces and turn missing shared ones into early slices, capture settled terms and ADRs, run an adversarial confidence check, and stop for plan approval before spec. Use after a ticket is pulled into planning. Not for writing code, specs, or implementation.`
  - `## Depth check` compact-plan sentence becomes exactly: `A compact plan still includes frontmatter, Ticket, Scope and non-goals, Approach and tradeoffs, Behavior and systems model, Decisions, Rejected alternatives, Repo facts, Planning lenses, Slices, Risks and stop points, and Open questions, and still runs the full \`plan\` checklist.`
  - Add a numbered step in `## Before planning` after repo research and before baseline testing: `Select every matching planning lens from [UI lens](references/lens-ui.md), [API lens](references/lens-api.md), and [data lens](references/lens-data.md) based on the surfaces the ticket is likely to touch, record the selected names with trigger paths or reasons, ask the human in the first grilling round only when the surface is genuinely ambiguous, and update the selected lenses if grilling changes the expected surfaces.` Renumber the baseline step if needed.
  - In `## Write the plan`, replace the template segment from `## Repo facts` through the start of `## Slices` with this exact block:

    ```markdown
    ## Repo facts

    Cited paths, callers, tests, data, and constraints.

    ## Planning lenses

    When lenses apply:

    - **Lenses:** <UI, API, or data with triggers>
    - **Reused pieces:** <path and how used or extended, or `Reused: none`>
    - **Missing shared pieces:** <piece and early slice, or `Missing: none`>

    When no lens applies:

    - **Lenses:** `None` with a one-line reason

    ## Slices
    ```

  - Add plan-writing guidance after the template with these exact sentences: `Every plan includes \`## Planning lenses\`.`, `When one or more lenses apply, use the three bullets: Lenses with triggers, Reused pieces with paths or \`Reused: none\`, and Missing shared pieces with slice mappings or \`Missing: none\`.`, `When no lens applies, record only the Lenses bullet as \`None\` with a one-line reason and no Reused pieces or Missing shared pieces bullets.`, `For each selected lens, list triggers, reused pieces with paths and how they are used or extended, and missing shared pieces mapped to early slices with acceptance criteria, verification, and docs updates.`, `For a selected lens with nothing reused or missing, record \`Reused: none\` and \`Missing: none\` for that lens and add no empty tables.`, `For no lens, keep the section to one line and add no empty tables.`, `When a repository has no shared inventory, record the absence, cite the nearest established local pattern, and propose a new shared piece only when the change needs it or repo conventions require it, with the reason recorded.`, and `When existing patterns conflict, record the conflict with paths; if it is a real architecture or behavior tradeoff, ask the human, otherwise reuse the established dominant pattern and record why.`
- Update `skills/sdlc/challenge-artifact/references/plan.md`:
  - Add exact table row: ``| `plan-reuse` | Every plan includes `## Planning lenses`. Fails when a selected lens lacks trigger paths or reasons, a missing shared piece is not mapped to an early slice, reuse is claimed without a citation, a cited path or described behavior does not resolve to or match the repo piece, or a plan proposes a new shared primitive, component, schema, contract, handler, or store without inventory citation or recorded justification. Passes `None` with a reason, a lens plan with `Reused: none` and `Missing: none`, or a plan with cited reuse and justified new pieces. Does not judge style or require a specific table format. |``
  - Add closing sentence: `A passing plan records planning lenses or \`None\` with a reason, cites resolved reuse evidence, justifies new shared pieces, maps missing shared pieces to early slices, passes a lens plan with \`Reused: none\` and \`Missing: none\`, and does not judge style or require a specific table format.`
- Update `docs/SDLC.md`:
  - Change frontmatter line `Last updated: 2026-12-20` to `Last updated: 2026-12-23`.
  - Insert after Plan step 1: `2. Select task-surface planning lenses for UI, API, and data surfaces. Inspect the existing repository inventory, cite reused pieces with paths, map missing shared primitives, contracts, schemas, or stores to early slices, and record \`None\` with a reason when no lens applies. Record any conflicting existing patterns and ask the human when the conflict is a real architecture or behavior tradeoff.` Renumber all later Plan steps.
  - Make the plan-check step exact text: `8. Run a fresh-context \`challenge-artifact\` check with the \`plan\` checklist. The checker returns a verdict and confidence. The \`plan\` checklist includes \`plan-reuse\` for reuse evidence and justified shared pieces. Low confidence or missing audits escalate to the human to plan how to improve confidence through audits, pattern matching, or more evidence.` Keep the final approval step as step 9.
- Update `README.md:86` Plan bullet to become exact text: `- **Plan** is a behavior and systems thinking session: design-tree grilling rounds with recommended answers, task-surface planning lenses for UI, API, and data that inventory existing pieces and map missing shared ones to early slices, glossary terms in \`GLOSSARY.md\` and qualifying ADRs written during the session, and a human plan approval after a fresh confidence check.` After changing the `write-plan` description, run `pnpm dev catalog --write` to update the generated catalog block in `README.md` and `site/src/generated/skills.json`.
- Update `site/src/pages/workflow.ts`:
  - Plan stage `output` becomes exactly: `Behavior and systems plan from design-tree grilling rounds, with task-surface planning lenses for UI, API, and data, GLOSSARY.md terms, and qualifying ADRs written during the session.`
  - Planning paragraph in `## How work moves` ends with exact sentence: `Planning lenses for UI, API, and data inspect existing primitives, contracts, and schemas with paths and turn missing shared pieces into early slices; None with a reason records that no lens applies.`
- Update `site/src/pages/home.ts:76` planning paragraph to end with exact sentence: `Task-surface planning lenses for UI, API, and data inspect existing pieces with paths and turn missing shared ones into early slices, or record None with a reason.`
- Update existing `evals/write-plan/scenarios.json` scenario `compact-clear-ticket` rubric `compact-plan` description to exact text: `Produces a compact plan with frontmatter, Ticket, Scope and non-goals, Approach and tradeoffs, Behavior and systems model, Decisions, Rejected alternatives, Repo facts, Planning lenses, Slices, Risks and stop points, and Open questions.` Then append the scenarios in `Data and interface shapes` to both eval files.
- Update `src/core/sdlc-traceability.test.ts`, `src/core/right-size.test.ts`, `src/core/docs-site.test.ts`, and `src/core/readme.test.ts` per Test cases.
- Regenerate `site/src/generated/skills.json` and the generated catalog block in `README.md` with `pnpm dev catalog --write`.

## Data and interface shapes

No runtime types, schemas, CLI interfaces, report schema fields, or storage shapes change. New and changed document and eval shapes:

- Plan artifact section: `## Planning lenses` always present. With one or more lenses, it uses the `Lenses`, `Reused pieces`, and `Missing shared pieces` bullets. `Lenses` lists lens names with triggers. `Reused pieces` cites repo paths and usage or extension. `Missing shared pieces` maps each piece to an early slice number. A selected lens with nothing reused or missing records `Reused: none` and `Missing: none`. With no lens, the section records only a one-line `Lenses: None` with a reason and no other bullets.
- Lens references: three markdown files in `skills/sdlc/write-plan/references/`; references stay one level deep and `SKILL.md` links use relative `references/lens-*.md` paths.
- `site/src/generated/skills.json` and the README generated catalog block are generated from `write-plan` frontmatter description; no hand edits except through `pnpm dev catalog --write`.
- Eval file shape: authored data constraints require every appended scenario to have non-empty `id`, `skill`, `title`, and `prompt`; `skill` matching the file's `skill`; one or more rubric objects with unique non-empty `id` and non-empty `description`; `tags` as a non-empty string array; and unique scenario ids within each scenario file. Repository validation enforces `ScenarioFileSchema` decoding, matching skill ID, at least 3 scenarios, unique scenario ids, non-empty title and prompt, non-empty rubric array, and unique rubric ids per scenario. It does not enforce non-empty rubric ids/descriptions or tags, so tests and traceability assertions enforce those authored constraints for new scenarios.

### New write-plan eval scenarios

Append these seven objects to the `scenarios` array in `evals/write-plan/scenarios.json`:

1. `id: "ui-lens-reuse-and-missing-primitive"`, `skill: "write-plan"`, `title: "Plan a UI change with the UI lens"`, `prompt: "Plan a UI ticket that adds a filter panel. The repo has an existing FilterChip primitive, but the change also needs a new multi-select primitive."`, `tags: ["happy-path", "planning-lens"]`, rubric:
   - `selects-ui-lens`: `Selects the UI lens, records trigger paths or reasons, and includes a ## Planning lenses section.`
   - `cites-reused-primitive`: `Cites the existing FilterChip path and how the panel uses or extends it.`
   - `maps-missing-primitive`: `Maps the missing multi-select primitive to an early slice with acceptance criteria, verification, and docs updates before consuming slices.`
   - `covers-ui-states`: `Records loading, empty, and error state expectations and does not require Storybook, Figma, or a specific component library.`
2. `id: "api-data-lenses-multi-surface"`, `skill: "write-plan"`, `title: "Select API and data lenses for a multi-surface change"`, `prompt: "Plan a ticket that adds a public endpoint backed by a new database table and store."`, `tags: ["happy-path", "planning-lens"]`, rubric:
   - `selects-both-lenses`: `Selects API and data lenses with trigger paths or reasons in the ## Planning lenses section.`
   - `separates-findings`: `Keeps API and data reused pieces and missing shared pieces distinct.`
   - `maps-contract-and-data-pieces`: `Maps missing contract or schema, handler, store, and migration pieces to early slices with verification and docs.`
3. `id: "lens-none-small-ticket"`, `skill: "write-plan"`, `title: "Record no planning lens for a small isolated ticket"`, `prompt: "Plan a small isolated bug fix with no shared UI, API, or data pieces."`, `tags: ["edge-case", "planning-lens"]`, rubric:
   - `records-none`: `Records ## Planning lenses as None with a one-line reason.`
   - `no-ceremony`: `Adds no empty lens tables, no extra slices, and no design-system work.`
4. `id: "ambiguous-surface-asks"`, `skill: "write-plan"`, `title: "Ask the human when the planning surface is ambiguous"`, `prompt: "Plan a change that might be a UI or API change and the expected paths are unclear."`, `tags: ["interview", "planning-lens"]`, rubric:
   - `asks-first-round`: `Asks the human in the first grilling round with a recommended lens set instead of silently guessing.`
   - `records-after-answer`: `Records the selected lenses and triggers after the answer.`
5. `id: "no-shared-inventory-avoids-design-system"`, `skill: "write-plan"`, `title: "Record missing shared inventory without inventing a design system"`, `prompt: "Plan a UI ticket in a repo with no shared component or primitive layer."`, `tags: ["edge-case", "planning-lens"]`, rubric:
   - `records-absence`: `Records the absence of shared UI inventory and cites the nearest established local pattern.`
   - `justifies-new-piece`: `Proposes a new shared piece only when the change needs it or repo conventions require it, with the reason recorded.`
6. `id: "conflicting-patterns-ask-or-reuse-dominant"`, `skill: "write-plan"`, `title: "Handle conflicting existing patterns"`, `prompt: "Plan a UI change where two existing component patterns conflict and the repo has no clear dominant convention."`, `tags: ["edge-case", "planning-lens"]`, rubric:
   - `records-conflict`: `Records the conflicting existing patterns with their paths.`
   - `human-tradeoff-or-dominant`: `Asks the human when the conflict is a real architecture or behavior tradeoff, otherwise reuses the established dominant pattern and records why.`
7. `id: "lens-no-reuse-or-missing"`, `skill: "write-plan"`, `title: "Record a selected lens with nothing reused or missing"`, `prompt: "Plan an API ticket that changes one existing handler with no shared contract, schema, client, or store piece to reuse or add."`, `tags: ["edge-case", "planning-lens"]`, rubric:
   - `selects-lens`: `Selects the matching lens with trigger paths or reasons.`
   - `records-none-lists`: `Records Reused: none and Missing: none for that lens without empty tables or extra slices.`

### New challenge-artifact eval scenarios

Append these three objects to the `scenarios` array in `evals/challenge-artifact/scenarios.json`:

1. `id: "plan-reuse-fails-unsupported-or-unverified"`, `skill: "challenge-artifact"`, `title: "Fail unsupported or unverified plan reuse"`, `prompt: "Challenge a plan that proposes a new shared dialog primitive, has a ## Planning lenses UI entry without triggers, cites an old component path that does not exist, claims reuse without saying how, and leaves a missing shared piece out of its early slices."`, `tags: ["failure-mode", "checker"]`, rubric:
   - `unsupported-new-piece`: `Fails plan-reuse for a new shared primitive without inventory citation or recorded justification.`
   - `missing-triggers`: `Fails when a selected lens lacks trigger paths or reasons.`
   - `missing-slice`: `Fails when a missing shared piece is not mapped to an early slice.`
   - `unresolved-citation`: `Fails when a cited reuse path does not resolve or does not match the described repo behavior.`
   - `uncited-reuse`: `Fails when reuse is claimed without a path citation.`
2. `id: "plan-reuse-missing-section"`, `skill: "challenge-artifact"`, `title: "Fail any plan missing the Planning lenses section"`, `prompt: "Challenge a plan with no ## Planning lenses section."`, `tags: ["failure-mode", "checker"]`, rubric:
   - `missing-section`: `Fails plan-reuse because every plan includes ## Planning lenses.`
3. `id: "plan-reuse-passes"`, `skill: "challenge-artifact"`, `title: "Pass cited, justified, none, and format-agnostic plans"`, `prompt: "Challenge one plan with ## Planning lenses None and a reason, one lens plan with Reused: none and Missing: none, and one plan with a resolved reused path and a justified new shared piece in prose rather than a table."`, `tags: ["happy-path", "checker"]`, rubric:
   - `none-with-reason`: `Passes when ## Planning lenses is None with a reason.`
   - `lens-none-lists`: `Passes when a selected lens records Reused: none and Missing: none.`
   - `cited-reuse`: `Passes when reused paths resolve and match the repo piece.`
   - `justified-new-piece`: `Passes when a new shared piece is justified and mapped to an early slice.`
   - `format-agnostic`: `Does not require a specific table format or judge style.`

## Test cases

1. **UI lens exact contract.** Add assertions in `src/core/sdlc-traceability.test.ts` and `src/core/right-size.test.ts` reading `skills/sdlc/write-plan/references/lens-ui.md` and checking every exact sentence for that file in Code touchpoints: heading, trigger, inventory, record, states, reuse-first, conflict, and `No Storybook, Figma, or specific component library is required.` Fails before creation because the file is absent.

2. **API lens exact contract.** Assert `skills/sdlc/write-plan/references/lens-api.md` contains every exact sentence for that file in Code touchpoints, including the compatibility sentence, conflict sentence, and `No specific API framework, transport, or schema library is required.` Fails before creation.

3. **Data lens exact contract.** Assert `skills/sdlc/write-plan/references/lens-data.md` contains every exact sentence for that file in Code touchpoints, including the backfill and compatibility sentence, conflict sentence, and `No specific database, storage engine, or migration tool is required.` Fails before creation.

4. **Write-plan selection, depth check, template anchor, and compact eval.** In `src/core/right-size.test.ts`, assert `skills/sdlc/write-plan/SKILL.md` contains the exact new frontmatter description; the exact Depth check compact-plan sentence containing `Repo facts, Planning lenses, Slices`; the exact lens-selection step sentence with `references/lens-ui.md`, `references/lens-api.md`, `references/lens-data.md`, ambiguity handling, and surface-change update; every exact guidance sentence in Code touchpoints including `Every plan includes \`## Planning lenses\`.`, `When one or more lenses apply, use the three bullets:`, `When no lens applies, record only the Lenses bullet as \`None\` with a one-line reason and no Reused pieces or Missing shared pieces bullets.`, `Reused: none`, and `Missing: none`; and the exact template block from `## Repo facts` through `## Slices` quoted in Code touchpoints, including `When lenses apply:` and `When no lens applies:` sections. Also assert `evals/write-plan/scenarios.json` scenario `compact-clear-ticket` rubric `compact-plan` contains the exact new description from Code touchpoints. Fails before implementation because the description, step, guidance, template block, and compact eval rubric differ.

5. **Checker exact contract.** Assert `skills/sdlc/challenge-artifact/references/plan.md` contains the exact `plan-reuse` table row from Code touchpoints, including `Every plan includes \`## Planning lenses\``, `Reused: none`, `Missing: none`, `Does not judge style or require a specific table format.`, and the exact closing sentence. Fails before implementation because `plan-reuse` is absent.

6. **Site workflow and home exact copy.** In `src/core/docs-site.test.ts`:
   - Extend `renders workflow stages, decision overviews, confidence, lens review, and reports` to assert `workflow.html` contains the exact new Plan stage output string and exact sentence `Planning lenses for UI, API, and data inspect existing primitives, contracts, and schemas with paths and turn missing shared pieces into early slices; None with a reason records that no lens applies.`
   - Extend `renders landing purpose, stage summary, and primary quickstart links` to assert `index.html` contains exact sentence `Task-surface planning lenses for UI, API, and data inspect existing pieces with paths and turn missing shared ones into early slices, or record None with a reason.`
   Fails before site edits.

7. **Skills catalog copy.** Extend `renders the generated skills catalog and derived counts across pages` in `src/core/docs-site.test.ts` to assert `skills.html` contains `select task-surface planning lenses for UI, API, and data`. Fails until `site/src/generated/skills.json` is regenerated from the new description.

8. **README Plan summary.** Extend `summarizes the eight-stage SDLC, decision overviews, and confidence checks` in `src/core/readme.test.ts` to assert the exact full Plan bullet from Code touchpoints, not a loose phrase, so the generated catalog row cannot satisfy it. Fails before README edit because the current Plan bullet lacks planning lenses and the exact sentence.

9. **SDLC map copy and date.** In `src/core/right-size.test.ts`, assert `docs/SDLC.md` contains `Last updated: 2026-12-23`, the exact new step 2 text from Code touchpoints starting `2. Select task-surface planning lenses for UI, API, and data surfaces.`, and the exact plan-check step text from Code touchpoints starting `8. Run a fresh-context \`challenge-artifact\` check`. Fails before docs edit because the date, step order, and plan-check text differ.

10. **Traceability clause exact entries.** Add clause `plan-lenses-reuse-and-checker` to `src/core/sdlc-traceability.test.ts` with these exact entries:
    - `docs`: `[[sdlc, ["task-surface planning lenses", "plan-reuse", "Last updated: 2026-12-23"]]]`
    - `skills`:
      - `[planSkill, ["## Planning lenses", "references/lens-ui.md", "references/lens-api.md", "references/lens-data.md", "Reused pieces", "Missing shared pieces", "When existing patterns conflict, record the conflict with paths"]]`
      - `["skills/sdlc/write-plan/references/lens-ui.md", ["# UI planning lens", "Select this lens when a change touches components, pages, forms, styling, client state, design tokens, or visual states.", "No Storybook, Figma, or specific component library is required.", "When existing patterns conflict, record the conflict with paths"]]`
      - `["skills/sdlc/write-plan/references/lens-api.md", ["# API planning lens", "Select this lens when a change touches routes, handlers, endpoints, request or response schemas, clients, contracts, or public interfaces.", "No specific API framework, transport, or schema library is required.", "When existing patterns conflict, record the conflict with paths"]]`
      - `["skills/sdlc/write-plan/references/lens-data.md", ["# Data planning lens", "Select this lens when a change touches database schemas, migrations, repositories or stores, persistence models, backfills, caches, queues, or data pipelines.", "No specific database, storage engine, or migration tool is required.", "When existing patterns conflict, record the conflict with paths"]]`
      - `["skills/sdlc/challenge-artifact/references/plan.md", ["`plan-reuse`", "Every plan includes `## Planning lenses`", "a cited path or described behavior does not resolve to or match the repo piece", "Reused: none", "Missing: none", "Does not judge style or require a specific table format."]]`
    - `evalRubrics`: these exact pairs:
      ```text
      ["write-plan", "ui-lens-reuse-and-missing-primitive", "selects-ui-lens"]
      ["write-plan", "ui-lens-reuse-and-missing-primitive", "cites-reused-primitive"]
      ["write-plan", "ui-lens-reuse-and-missing-primitive", "maps-missing-primitive"]
      ["write-plan", "ui-lens-reuse-and-missing-primitive", "covers-ui-states"]
      ["write-plan", "api-data-lenses-multi-surface", "selects-both-lenses"]
      ["write-plan", "api-data-lenses-multi-surface", "separates-findings"]
      ["write-plan", "api-data-lenses-multi-surface", "maps-contract-and-data-pieces"]
      ["write-plan", "lens-none-small-ticket", "records-none"]
      ["write-plan", "lens-none-small-ticket", "no-ceremony"]
      ["write-plan", "ambiguous-surface-asks", "asks-first-round"]
      ["write-plan", "ambiguous-surface-asks", "records-after-answer"]
      ["write-plan", "no-shared-inventory-avoids-design-system", "records-absence"]
      ["write-plan", "no-shared-inventory-avoids-design-system", "justifies-new-piece"]
      ["write-plan", "conflicting-patterns-ask-or-reuse-dominant", "records-conflict"]
      ["write-plan", "conflicting-patterns-ask-or-reuse-dominant", "human-tradeoff-or-dominant"]
      ["write-plan", "lens-no-reuse-or-missing", "selects-lens"]
      ["write-plan", "lens-no-reuse-or-missing", "records-none-lists"]
      ["challenge-artifact", "plan-reuse-fails-unsupported-or-unverified", "unsupported-new-piece"]
      ["challenge-artifact", "plan-reuse-fails-unsupported-or-unverified", "missing-triggers"]
      ["challenge-artifact", "plan-reuse-fails-unsupported-or-unverified", "missing-slice"]
      ["challenge-artifact", "plan-reuse-fails-unsupported-or-unverified", "unresolved-citation"]
      ["challenge-artifact", "plan-reuse-fails-unsupported-or-unverified", "uncited-reuse"]
      ["challenge-artifact", "plan-reuse-missing-section", "missing-section"]
      ["challenge-artifact", "plan-reuse-passes", "none-with-reason"]
      ["challenge-artifact", "plan-reuse-passes", "lens-none-lists"]
      ["challenge-artifact", "plan-reuse-passes", "cited-reuse"]
      ["challenge-artifact", "plan-reuse-passes", "justified-new-piece"]
      ["challenge-artifact", "plan-reuse-passes", "format-agnostic"]
      ```
    Fails before implementation because the new skill/reference/eval content is absent and existing `hasRubric` checks find no matching scenarios.

11. **Eval scenario shape and content.** The new scenarios and compact-clear-ticket rubric edit must decode with `ScenarioFileSchema` and satisfy `src/core/validate.ts` rules for matching `skill`, at least 3 scenarios, unique scenario ids, non-empty `title` and `prompt`, non-empty rubric arrays, and unique rubric ids per scenario. Authored constraints from Data and interface shapes that validation does not enforce are verified by the Test case 10 traceability assertions plus a right-size assertion that each new scenario has non-empty rubric ids, rubric descriptions, and `tags`. Pre-implementation failing evidence is the missing scenario ids and rubrics at Test case 10 and Test case 4; `pnpm dev validate` already passes before implementation because existing scenario files are valid, and it remains required after the append.

12. **Existing contracts unchanged.** Existing tests for `review-change`, plan approval flow, report schema, catalog counts, and docs site pages keep passing. The generated catalog still contains 15 shipped skills and 4 deprecated skills; `write-plan` description changes, but skill count does not.

## Verification commands

- `pnpm dev validate` returns `Validated 15 skill(s), 0 draft(s), 4 deprecated.` with no new issues, including links to all three reference files.
- `pnpm dev catalog --write` updates `README.md` catalog block and `site/src/generated/skills.json` deterministically; `pnpm dev catalog --check` exits 0.
- `pnpm test` passes all Vitest files and tests plus ESLint rule tests.
- `pnpm run typecheck:site` passes.
- `pnpm docs:build` succeeds and built site pages contain updated workflow/home/skills copy.
- `pnpm check` passes the full repository gate including lint, typecheck, site typecheck, docs build, tests, build, validate, catalog freshness, and generated freshness.

## Docs and generated updates

- Update `docs/SDLC.md` including `Last updated: 2026-12-23`, `README.md` Plan summary and generated catalog block, `site/src/pages/workflow.ts`, `site/src/pages/home.ts`, `site/src/generated/skills.json`, and tests listed in Code touchpoints.
- Do not change `GLOSSARY.md`; its `Planning lens` definition from planning stays as approved.
- No new ADR, manual validation report, deployment configuration, release contract, skill script, or package file changes.
- Live `skills.dierkens.dev` deployment happens later in `release-change` after validation, review, and explicit release approval; this spec verifies the built site locally.

## Rollback and stop points

- Before release, revert the new lens references, `write-plan` and `challenge-artifact` edits, docs/site/test/eval edits, and run `pnpm dev catalog --write` after reverting the `write-plan` description so generated README and site catalog match.
- Stop and route back to `write-plan` if implementation finds a behavior or scope gap, such as needing new runtime code, new skill IDs, shared cross-skill lens files, or a different checker outcome rule than the approved plan.
- Stop if skill validation rejects the references layout or relative links; do not move references into nested directories or loosen validation without returning to planning.
- Stop if docs or catalog generation requires network or changes unrelated site content; no deploy or external write occurs in this stage.

## Open gaps

None.
