---
title: Task-surface planning lenses with primitive-first reuse
status: active
date: 2026-12-23
---

# Task-surface planning lenses with primitive-first reuse

## Ticket

GitHub issue #55: https://github.com/cdierkens/skills/issues/55

Problem: planning does not vary with the kind of software changing. `write-plan` has one skill, one plan template, and no reference files. It does not inspect existing UI primitives, API contracts, or data schemas before proposing new ones, and the plan checker has no reuse check.

Intended outcome: `write-plan` selects planning lenses from the surfaces the ticket will touch, records why each ran, inventories reused pieces with citations, and turns missing shared pieces into early plan slices. The plan checker requires reuse evidence and justification for any new shared primitive or abstraction.

Done criteria:

- `write-plan` selects applicable planning lenses and records why each ran.
- UI, API, and data lenses inspect the real inventory, record reused pieces with paths, and turn missing shared pieces into early vertical slices with verification and docs updates.
- The `challenge-artifact` plan checklist rejects unsupported new shared primitives or abstractions.
- Whether `review-change` shares lens names is decided and recorded.
- Skill source, references, docs, tests, and eval scenarios are updated and repository checks pass.

Discovery: `docs/discoveries/2026-12-23-planning-lenses.md`, selected candidate 1. Round-2 challenge report `docs/reports/challenge-artifact-discovery-2026-12-23-planning-lenses-round-2.report.json` passed with recommendation proceed, confidence 86, and no missing audits.

## Scope and non-goals

In scope:

- Add three planning lens references under `skills/sdlc/write-plan/references/`: `lens-ui.md`, `lens-api.md`, and `lens-data.md`.
- Add lens selection guidance, a `## Planning lenses` section in the plan template, and recording rules to `skills/sdlc/write-plan/SKILL.md`.
- Add the `plan-reuse` check to `skills/sdlc/challenge-artifact/references/plan.md`.
- Update `docs/SDLC.md` Plan stage details and the skills.dierkens.dev source copy (`site/src/pages/workflow.ts`, and `site/src/pages/home.ts` where it summarizes planning) to mention planning lenses and reuse.
- Regenerate `site/src/generated/skills.json` with `pnpm dev catalog --write` if `write-plan` or `challenge-artifact` frontmatter descriptions change, and update docs-site/catalog tests as needed.
- Add and update eval scenarios and traceability tests for `write-plan` and `challenge-artifact`.
- Confirm and record the glossary term `Planning lens` in `GLOSSARY.md`.

Non-goals:

- Changing `review-change` or adding shared lens files across skills.
- New standalone skill IDs, catalog entries, or install changes.
- Figma, Storybook, or a specific component library as a hard dependency.
- Automatic creation of a design system or shared abstraction layer in repos that lack one.
- Implementing missing primitives or contracts during planning.
- Changing the planning approval gate, spec boundary, or report schema.

## Behavior and systems model

Actors: the planning human and the agent running `write-plan`; the fresh-context checker running `challenge-artifact`.

Inputs: ticket text, discovery, repo paths, existing components, contracts, schemas, stores, docs, and tests.

Lens selection:

- During repo research, `write-plan` identifies likely touched surfaces and selects every matching lens.
- UI lens applies to components, pages, forms, styling, client state, design tokens, or visual states.
- API lens applies to routes, handlers, endpoints, request or response schemas, clients, contracts, or public interfaces.
- Data lens applies to database schemas, migrations, repositories or stores, persistence models, backfills, caches, queues, or data pipelines.
- The agent records selected lens names and concrete trigger paths or reasons in the plan. It asks the human in the first grilling round only when the surface is genuinely ambiguous.

Plan artifact:

- Every plan has a `## Planning lenses` section. The section is the single relevance record: it either names selected lenses with triggers and their reuse/missing findings, or records `None` with a one-line reason.
- When lenses apply, it lists each lens and its trigger. Then it records reused pieces with paths and how the change uses or extends them, and missing shared pieces mapped to the slice that creates or extends them. If a lens finds nothing reusable and nothing missing, it says so and moves on.
- Missing shared pieces appear as early vertical slices before slices that consume them. Each such slice has observable acceptance criteria, verification, and docs updates that fit the target repo. It may be a UI primitive, shared component, API contract or schema, handler pattern, store, or data migration.
- The lens does not force a new shared piece when the change does not need one. When a repo has no shared inventory, the lens records the absence and cites the nearest established local pattern. It proposes a new shared piece only when the change needs it or repo conventions require it, with the reason recorded.

Failure and edge paths:

- Ambiguous surface: ask the human in the first grilling round with a recommended lens set.
- Multiple surfaces in one ticket: run all matching lenses and keep each lens's reused and missing pieces distinct.
- Missing inventory or no shared layer: record the absence instead of inventing ceremony or a design system.
- Conflicting existing patterns: record the conflict; if it is a real architecture or behavior tradeoff, ask the human; otherwise reuse the established dominant pattern and record why.
- Checker: `plan-reuse` fails any plan missing `## Planning lenses`, any plan with selected lenses missing triggers or missing-piece slice mapping, any uncited reuse claim, any cited path or described behavior that does not resolve to or match the repo piece, and any proposed new shared primitive, component, schema, contract, handler, or store without inventory citation or recorded justification. It passes `None` with a reason, a lens plan with `Reused: none` and `Missing: none`, or a plan with cited reuse and justified new pieces. It does not judge style or require a specific table format.

System boundary: `write-plan` owns lens definitions and plan recording. `challenge-artifact` owns the independent check. `review-change` stays unchanged and continues its four default review lenses plus risk-specific lenses.

## Approach and tradeoffs

Keep the lenses as reference files inside `write-plan` and load only the selected ones. This matches the repo's skill layout, keeps installed skills self-contained, and avoids expanding the catalog for guidance only one stage uses. It also keeps planning focused on behavior and systems before the mechanical spec.

The main tradeoff is that planning and review use different lens vocabularies. That is intentional: planning lenses govern what must be inventoried and scheduled before implementation, while review lenses govern defect-finding on a diff. Duplicating or coupling them now would add cross-skill edits and drift risk without proof that shared names help.

The checker gets one explicit `plan-reuse` rule rather than an auto-fix or a broad architectural review. This keeps the check deterministic and evidence-based: it asks for citations, justification, and slice mapping, not aesthetic preferences.

Rejected alternatives:

- **UI-only pilot:** rejected by human decision. UI evidence is strongest, but all three surfaces can share the same selection and recording contract now.
- **Separate UI, API, and data planning skills:** rejected because they would duplicate lifecycle mechanics, add catalog surface, and fragment the plan gate.
- **Edit `review-change` to share lens names:** rejected for this ticket to avoid cross-stage coupling and extra docs, ADR, catalog, and eval work.
- **Always require detailed reuse tables:** rejected because small one-off tickets would get empty ceremony.
- **Checker looks only for the section heading:** rejected because that would reward boilerplate instead of verified reuse evidence.

## Decisions

Human decisions from planning round 1 on 2026-12-23:

- Cover UI, API, and data surfaces in this ticket.
- Put lenses under `skills/sdlc/write-plan/references/` as reference files, not standalone skills.
- Keep planning lenses local to `write-plan`; leave `review-change` unchanged.
- Let `write-plan` select lenses from the ticket and expected repo paths, record triggers, and ask the human only when ambiguous.
- Add the `## Planning lenses` plan section and the `plan-reuse` checker check.
- Confirm the glossary term `Planning lens`, written to `GLOSSARY.md`.

Agent decisions recorded for visibility:

- Use file names `lens-ui.md`, `lens-api.md`, and `lens-data.md` directly under `references/`, satisfying the repo's one-level reference rule.
- Record `None` with a reason when no lens applies, and avoid empty detail when a lens finds no reusable or missing pieces.
- Keep the checker evidence-based and allow plans with no shared pieces to pass cleanly.
- No ADR is required. The choices are reversible, contained to planning skill guidance and one checker rule, and do not change the lifecycle contract or package boundaries.

## Repo facts

- `skills/sdlc/write-plan/SKILL.md:24-112` requires repo research and a grilling decision tree but has no surface selection, reference files, or reuse inventory in the plan template. Its plan template has Ticket, Scope and non-goals, Behavior and systems model, Approach and tradeoffs, Decisions, Rejected alternatives, Repo facts, Slices, Risks and stop points, and Open questions.
- `skills/sdlc/challenge-artifact/references/plan.md` checks `plan-ticket-fit`, `plan-approach`, `plan-evidence`, `plan-decisions`, `plan-human-decisions`, `plan-behavior-paths`, `plan-slices`, `plan-verification`, `plan-risk`, `plan-docs`, and `plan-status`. No reuse check exists.
- `skills/sdlc/review-change/SKILL.md:22-33` defines four default review lenses and a risk-specific lens for special surfaces such as payments, auth, public APIs, or cross-repo contracts.
- `src/skill-scripts/meta/audit-skills/audit-skills.ts:541` enforces `references must stay one level deep; move nested files directly under references/`. `src/core/validate.ts` checks skill markdown links and layout.
- `docs/SDLC.md:52-62` describes the Plan stage steps. `README.md:86` summarizes the Plan stage. `site/src/pages/workflow.ts:12-17` holds the Plan row text and `site/src/pages/workflow.ts:98` summarizes planning. `site/src/pages/home.ts:76` summarizes planning on the home page. `site/src/generated/skills.json:97-100` holds the catalog entry and description for `write-plan`; catalog freshness is checked by `pnpm dev catalog --check`. `src/core/right-size.test.ts:73-95` asserts key `write-plan` and `review-change` wording. `src/core/docs-site.test.ts` checks site copy. The docs site is built with `pnpm docs:build` and deployed to `skills.dierkens.dev` during the release stage, not during planning or implementation.
- `evals/write-plan/scenarios.json` has 10 scenarios covering grilling, docs writes, confidence, approval, unattended runs, declined decisions, caps, compact plans, direct tickets, and missing discovery checks. `evals/challenge-artifact/scenarios.json` covers checklists, verdict, confidence, rounds, blocked behavior, and caps.
- `src/core/sdlc-traceability.test.ts` maps SDLC clauses to docs, skill text, and eval rubric ids. Its plan skill checks expect current wording such as `design tree`, `frontier`, `default 80`, and plan approval fields.
- `src/core/contracts/report.ts` defines the version 1 report schema. No report schema change is needed.
- Current baseline on 2026-12-23: `pnpm dev validate` reports `Validated 15 skill(s), 0 draft(s), 4 deprecated.` `pnpm test` passes 21 test files and 174 tests, plus the eslint rule test.
- `GLOSSARY.md` did not exist before this planning session. The `Planning lens` term was confirmed in round 1 and written during the session.

## Slices

### Slice 1: Planning lens guidance, selection, and plan recording

- **Value:** a planner can load UI, API, or data guidance, inventory existing pieces with citations, and produce a plan that schedules missing shared pieces as early slices.
- **Scope:** create `skills/sdlc/write-plan/references/lens-ui.md`, `lens-api.md`, and `lens-data.md`; update `skills/sdlc/write-plan/SKILL.md` with selection guidance, the `## Planning lenses` template section, compact-plan section list, recording rules, ambiguity path, and no-ceremony rule; write `GLOSSARY.md`; update `docs/SDLC.md` Plan section, `README.md` Plan summary, `site/src/pages/workflow.ts` Plan output and planning summary, and `site/src/pages/home.ts` planning summary; regenerate `site/src/generated/skills.json` if `write-plan` or `challenge-artifact` frontmatter descriptions change; add `write-plan` eval scenarios and traceability/right-size test coverage; update docs-site and catalog test expectations, including an explicit docs-site assertion for the planning lens and reuse copy.
- **Behavior and failure paths:** cover single-surface, multi-surface, no-lens, ambiguous-surface, no-existing-inventory, conflicting-pattern, and small-ticket paths from the behavior model. Lens references stay repo-agnostic and have no Figma, Storybook, or component-library hard dependency. If a skill description changes, catalog regeneration keeps `site/src/generated/skills.json` and the deployed site source in sync; catalog drift fails `pnpm dev catalog --check` until regenerated.
- **Acceptance criteria:** `write-plan` names how and when each of the three lenses is selected and records why; lens references each require inventory lookup, reuse citations, missing shared-piece mapping to early slices, verification, and docs expectations; every plan template, including compact plans, shows `## Planning lenses`; plans can record `None` with a reason and lens plans can record `Reused: none` and `Missing: none`; glossary contains the confirmed term; `docs/SDLC.md`, `README.md`, and site source mention planning lenses, reused inventory, and missing shared pieces, with `site/src/generated/skills.json` current; `src/core/docs-site.test.ts` asserts the site copy; new write-plan eval scenarios cover UI reuse, API/data selection, no-lens small ticket, and ambiguous surface.
- **Verification:** `pnpm dev validate`; `pnpm dev catalog --check`; `pnpm test`; `pnpm run typecheck:site`; `pnpm docs:build`; `pnpm check`.
- **Docs updates:** `GLOSSARY.md`, `docs/SDLC.md`, `README.md`, `site/src/pages/workflow.ts`, `site/src/pages/home.ts`, generated `site/src/generated/skills.json` if descriptions change, skill references and `write-plan` skill text, eval scenarios, traceability and right-size tests, docs-site tests. The live `skills.dierkens.dev` deploy stays in the release stage.
- **Depends on:** None.
- **Rollback or stop:** revert slice files and rerun tests. Stop if reference layout or doc updates conflict with validation rules.

### Slice 2: Plan reuse checker enforcement

- **Value:** fresh plan checks reject unsupported new shared primitives or abstractions and missing reuse evidence, so the planning behavior is enforced beyond guidance.
- **Scope:** add `plan-reuse` to `skills/sdlc/challenge-artifact/references/plan.md`; add `challenge-artifact` eval scenarios and rubrics naming each fail and pass branch: failing unsupported new abstraction, missing `## Planning lenses` section, missing lens trigger or slice mapping, unresolved or misdescribed reuse citation; passing `None` with a reason, lens with `Reused: none` and `Missing: none`, cited reuse, and justified new shared piece. Update traceability tests and any `challenge-artifact` skill wording or report checks needed; record final verification evidence.
- **Behavior and failure paths:** checker fails unsupported new shared pieces, missing `## Planning lenses` in any plan, missing lens triggers or slice mapping, uncited reuse claims, and citations whose paths or described behavior do not resolve against the repo. It passes `None` with a reason, a lens plan with `Reused: none` and `Missing: none`, or a plan where existing inventory resolves and is cited and new pieces are justified. It does not judge style or require a specific table format.
- **Acceptance criteria:** `plan-reuse` appears in the plan checklist with clear fail and pass conditions; challenge eval scenarios and rubrics cover every failing and passing branch listed above; traceability matrix maps the new planning lens and reuse clauses to docs, skills, references, and eval rubrics; full repository checks pass.
- **Verification:** `pnpm test`; `pnpm dev validate`; `pnpm check`.
- **Docs updates:** `skills/sdlc/challenge-artifact/references/plan.md`, `evals/challenge-artifact/scenarios.json`, `src/core/sdlc-traceability.test.ts`, and any plan/challenge tests needed.
- **Depends on:** Slice 1.
- **Rollback or stop:** remove `plan-reuse` and its tests/scenarios together. Stop if checker rules conflict with an approved plan section shape.

## Risks and stop points

- Lens ceremony on small tickets: stop and simplify if the plan section cannot stay one line when nothing applies.
- False lens selection: record triggers and ask the human when ambiguous; revise lens triggers if evals show misses.
- Checker overreach: keep `plan-reuse` evidence-based and format-agnostic; if it rejects valid compact plans, narrow the rule before proceeding.
- Traceability drift: update `sdlc-traceability.test.ts`, `right-size.test.ts`, and docs-site tests alongside skill text. If skill descriptions change, regenerate `site/src/generated/skills.json` and run `pnpm dev catalog --check`; released site deployment and live verification happen in the release stage.
- Repo-specific leakage: lens references must describe repository-agnostic discovery steps, using examples without requiring any library or tool.
- No new skill IDs or scripts are expected. If a later choice adds either, stop and update catalog, install docs, and tests explicitly.

## Open questions

None.
