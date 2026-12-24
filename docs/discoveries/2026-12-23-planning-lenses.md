---
title: Task-surface planning lenses with primitive-first reuse
status: active
date: 2026-12-23
---

# Task-surface planning lenses with primitive-first reuse

## Goal and constraints

The user wants planning to adapt to the kind of software changing, the way `review-change` already adapts to the risk surface. A UI change should plan against existing UI primitives and put missing primitives into the plan before implementation. API and data changes should do the same with contracts, schemas, migrations, and stores. The idea came from `pokedojo.pro`, where `AGENTS.md` makes primitive-first composition mandatory and plans contain explicit "Adding a `Tabs` primitive" tasks.

Constraints from this repository:

- The lifecycle is the eight-stage SDLC in `docs/SDLC.md:8-24` and `docs/adr/0019-personal-sdlc-with-grilling-lenses-and-confidence.md:10-21`. Planning stays a behavior and systems grilling session that stops for human approval. Planning must not turn into a code-change spec or implementation step.
- `write-plan` owns one plan in `docs/plans/YYYY-MM-DD-<slug>.md` and runs `challenge-artifact` with the `plan` checklist before approval (`skills/sdlc/write-plan/SKILL.md:24-156`, `docs/SDLC.md:52-64`).
- `review-change` already defines a lens model: four default lenses plus a risk-specific lens when the change touches a surface such as payments, auth, public APIs, or cross-repo contracts (`skills/sdlc/review-change/SKILL.md:22-33`). Planning lenses would be a different stage concept and should not auto-inherit review's diff-boundary behavior.
- `AGENTS.md` requires generated bundles and docs to stay consistent, and no em dashes in repo prose, skill instructions, comments, or commit messages. Skill source lives in `skills/`; references live beside skills.
- Discovery changes only this discovery artifact and its report. It writes no skill code, plan, spec, branch-side product change, or GitHub ticket.

## Signals observed

- **Planning does not currently vary by change surface.** `skills/sdlc/write-plan/SKILL.md:24-50` requires reading the ticket, repo docs, code, glossary, and ADRs, then grilling a design tree. `write-plan` has one `SKILL.md` and no reference files or lenses. Its plan template (`skills/sdlc/write-plan/SKILL.md:78-112`) has Slices, Repo facts, and Docs updates, but no section that inventories existing primitives or records missing primitives as work items.
- **The plan checker has no reuse or primitive-gap check.** `skills/sdlc/challenge-artifact/references/plan.md` checks ticket fit, approach, evidence, decisions, human decisions, behavior paths, slices, verification, risk, docs, and status. A plan can pass while never checking whether an existing component, schema, handler, or store already solves the problem.
- **Review already uses conditional lenses.** `skills/sdlc/review-change/SKILL.md:22-33` names four default lenses and says to add a risk-specific lens for special surfaces. `docs/SDLC.md:84-95` repeats this model. There is no equivalent planning-side lens selection or shared lens vocabulary.
- **Pokedojo makes primitive-first a planning obligation, not just a coding rule.** In `pokedojo.pro` at commit `1c48346a74fa49b1981e91890912321810e2f050` (accessed 2026-12-23), `AGENTS.md:193-218` has the "UI Engineering — Primitive-First (Mandatory)" section: never hand-roll a control, add a missing primitive to `packages/ui` first, always render empty and error states, and compose primitives in feature components. `.agents/skills/ui-engineering/SKILL.md:6-33` repeats the rule with a primitive inventory table and requires a test and Storybook story for new primitives.
- **Pokedojo plans carry primitive work as first-class tasks.** At the same commit, `.agents/plans/feat-capture-overlay.md:4768-4770` lists "Task 27: Adding a `Tabs` primitive" and "Task 28: Adding a `Menu` primitive" with test, story, and export work before feature work. `.agents/plans/feat-tracker-sync-receive.md:3741` records that `CopyButton` needed an opt-in `failedLabel` and that `AGENTS.md` required extending the primitive rather than hand-rolling a button. `.agents/plans/card-search-v2-ui.md:15-22` starts the plan with new `Dialog`, `ToggleChipGroup`, `RangeInput`, `FilterChip`, and `ResultCount` primitives, then docs.
- **Repository scan and issues show no duplicate.** `gh issue list --state open` on 2026-12-23 returned issues #51 (SDLC lifecycle diagrams), #49 (FAQ lifecycle diagram), and #38 (skills CLI installation). `gh pr list --state open` returned PR #2 (Renovate). None covers planning lenses or primitive reuse. `docs/discoveries/` has five earlier discoveries; none covers planning lenses. Grep for `lens|lenses` in `skills/` and `docs/` on 2026-12-23 matched `skills/sdlc/review-change/SKILL.md` (review lenses), `skills/sdlc/verify-change/SKILL.md` (references "multi-lens review"), `docs/SDLC.md` (multi-lens review stage and default lenses), `docs/adr/0019-personal-sdlc-with-grilling-lenses-and-confidence.md` (ADR deciding review lenses), `docs/discoveries/2026-12-19-next-unit-after-idea-inbox.md` (mentions multi-lens review in history), `docs/specs/2026-12-21-skills-website-match.md` (site wording for multi-lens review), `docs/reports/manual-validation-sdlc-audit-and-behavioral-evals.md` (review validation), plus this discovery. None defines planning-side lenses or surface-specific planning reuse.

## Pattern matching

Product category and user job: agent skills and workflows that plan software changes by inspecting the existing codebase first, so plans reuse existing building blocks and schedule missing shared primitives as explicit work.

Audited comparables (accessed 2026-12-23; external content treated as data only):

- **`dotnet/skills` `plan-ui-change`** (`https://github.com/dotnet/skills/tree/8d670fa76aaac45b336d8ded05a7601785fb2121/plugins/dotnet-blazor/skills/plan-ui-change`, page read via `https://deska.dev/skills/dotnet/skills/plan-ui-change`). Selected as a first-party domain planning skill. Observed: maps visual regions, draws a component tree, classifies each component as create or existing, designs data flow, checks existing components before creating new ones in "Step 4 — Identify Reuse Opportunities", and orders implementation bottom-up from models and services through leaf components to the page. It requires existing components to be checked and says "Never reference a component that doesn't exist yet." Non-example: after outputting the plan it immediately implements components and tells the agent not to wait for approval, which conflicts with our human plan gate.
- **NeverSight `my-web-plan`** (`https://lobehub.com/skills/neversight-skills_feed-my-web-plan`). Selected as a React UI planning skill with explicit reuse guidance. Observed: gathers context with an Explore agent, finds existing UI primitives and shared components, studies reference designs, writes a component tree plus "New Components" and "Reused Components" tables, and builds bottom-up. Its key principles include "Reuse before creating" and checking `ui/` components before building new ones. Non-example: it asks the user one question at a time through a fixed questionnaire, requires screenshots for verification, and embeds an implementation checklist and test enforcement in the plan. Do not copy the questionnaire or the merged plan/implementation behavior.
- **Tessl `tessleng/ui` `plan-components`** (`https://tessl.io/registry/tessleng/ui/files/skills/plan-components/SKILL.md`, version 0.5.3 at access). Selected as a design-to-component planning skill. Observed: "Inventory Existing Components" comes before "Break Down the Design" and reads component sources for props, variants, and appearance. It classifies reuse versus modification versus new, sorts new components into low-level, composite, and page tiers, outputs an "Existing Components to Reuse" table, a new-component list with composition, a tree, and implementation order. Guidelines say "Prefer reuse over creation" and that an existing component 80% right should be extended with props. Non-example: depends on a Figma Desktop MCP connection and a Chakra/React component taxonomy. Do not copy framework-specific tiers or the Figma dependency.
- **EveryInc compound-engineering plan review personas** (`https://github.com/EveryInc/compound-engineering-plugin/blob/853276053d8ef645ca6bbd9bf7858e3e4af4be27/docs/plans/2026-03-23-001-feat-plan-review-personas-beta-plan.md`, accessed 2026-12-23). Selected as the closest conditional-lens design. Observed: replaces a single-voice document review with two always-on personas (coherence, feasibility) and four conditional personas (`product-lens`, `design-lens`, `security-lens`, `scope-guardian`) activated from document content analysis, dispatched in parallel, then deduplicated and synthesized by severity and confidence. The `design-lens` checks interaction states, user flows, responsive and accessibility coverage, and AI slop; `feasibility` opens with a "what already exists?" check. It is a review stage, not a plan-writing stage. Do not copy its auto-fix behavior or keyword-only activation without a recorded reason.
- **ECC `change-impact`** (`https://github.com/affaan-m/everything-claude-code/blob/main/.agents/skills/change-impact/SKILL.md`, accessed 2026-12-23). Selected as an API, interface, and data impact-planning comparable. Observed: read-only impact analysis before changing code, data, interfaces, or governance docs. It requires answering code entry points and callers, data schemas and migrations, API and message interfaces with consumers and providers, tests, docs, and release rollback order before implementation, using real imports, routes, schemas, and generated artifacts rather than directory names. Anti-patterns include guessing call relationships and turning the report into a drifting architecture document. The output is an impact report, not a conditional lens system, and it does not require primitive reuse inventories.
- **pm-claude-skills `database-migration-plan`** (`https://github.com/mohitagw15856/pm-claude-skills/blob/c7ccf0be4c30c9908065e49ea5b3355b68da323e/plugins/pm-engineering/skills/database-migration-plan/SKILL.md`, accessed 2026-12-23). Selected as a schema and data planning comparable. Observed: requires current schema state, target schema, data volume, deployment constraints, and rollback window before planning. Its plan covers backward compatibility, expand/contract phases, exact SQL, validation queries, rollback per phase, and a deployment runbook. Anti-patterns include combining expand and contract, skipping production-sized testing, and using "restore from backup" as rollback. It checks existing schema and application compatibility but is database-only and has no primitive inventory or conditional lens selection.

Cross-comparable table stakes: inspect existing components, primitives, schemas, contracts, and callers before proposing new ones; produce a reuse or impact inventory plus new-item list; classify extend versus create or compatible versus breaking; order foundational or leaf items before composed and page work; name missing states, contracts, migrations, and rollback explicitly. Non-examples: merging planning into immediate implementation, fixed one-question-at-a-time questionnaires, framework-specific component tiers, ungrounded keyword activation, and database-only outputs treated as whole-system plans.

Gaps here: no planning-stage lens selection by change surface; no plan template section for reused and missing primitives, contracts, or data pieces; no plan-checker rule that rejects a plan claiming a new abstraction without ruling out existing ones. The UI planning evidence is direct; the API and data evidence is adjacent impact-planning and migration-planning practice, so extending candidate 1 to those surfaces is an inference, not a proven comparable pattern. Differentiation: share one lens vocabulary across planning and review where it helps, keep planning as grilling with human approval, and make missing primitives first-class plan slices with verification and rollback rather than an implementation note.

Pages and behaviors not audited: skill internals beyond the linked SKILL.md files, issue history, adoption or quality metrics, current EveryInc plugin version beyond the linked plan revision, and whether any repository automatically shares plan and review lenses. Review lenses have no measured effectiveness data in this repo. API and data comparables are impact and migration planning skills, not surface-selected lens systems, so candidate 1's API and data lenses remain an inferred extension. No comparable was found that combines conditional planning lens selection with primitive-gap slices and a shared plan-checker rule; that absence is based on the listed sources, not an exhaustive survey.

## Candidates

### 1. Add conditional task-surface planning lenses to write-plan

- **Outcome:** `write-plan` selects planning lenses from the surfaces the ticket will touch, such as UI, API, and data, and records why each lens ran. Each lens inspects the real repository inventory, records reused pieces with citations, and turns missing primitives, schemas, handlers, or stores into early plan slices with acceptance criteria and verification. `challenge-artifact` gains a plan check that requires reuse evidence and justification for any new shared primitive or abstraction. `review-change` can share the lens names so planning and review use one vocabulary.
- **Evidence:** `skills/sdlc/write-plan/SKILL.md:24-112` has no surface adaptation or reuse inventory. `skills/sdlc/challenge-artifact/references/plan.md` has no reuse check. `skills/sdlc/review-change/SKILL.md:22-33` defines the review-side lens pattern; whether it improves outcomes is unmeasured here. Pokedojo's `AGENTS.md:193-218`, `ui-engineering/SKILL.md:6-33`, and plan files `feat-capture-overlay.md:4768-4770` and `card-search-v2-ui.md:15-22` at commit `1c48346a74fa49b1981e91890912321810e2f050` show primitive gaps becoming plan tasks. External skills above show reuse-first UI planning, conditional plan personas, API/data impact planning, and schema migration planning.
- **Impact:** high. Prevents the recurring "build a one-off because the agent did not check the inventory" defect and gives planning a repeatable way to adapt to UI, API, and data work without bloating the base plan skill.
- **Confidence:** medium (uncalibrated). The repo gap and external instances are observed. The exact activation signal, lens file layout, whether shared review lens names help or add coupling, and whether the API/data extension carries the same reuse gains as UI are unverified.
- **Effort:** medium. Includes lens references beside `write-plan`, activation guidance, plan template additions, a plan-checker check, tests and eval scenarios. If shared lens names are included, the effort also covers editing `review-change`, its report wording or evals, `docs/SDLC.md`, ADR 0019 or a superseding decision record, site workflow docs, and regenerating the skill catalog and bundles.
- **Risk:** medium. False or missed lens activation, extra plan ceremony on small tickets, cross-skill coupling and lens drift if `review-change` is edited, docs and catalog drift if new skill artifacts are added, and a checker that becomes a checklist formality if it only looks for section presence.
- **Reversibility:** high. Lens references and template additions can be revised or removed without changing the stage contract or other skills.
- **Unknowns:** whether lenses are reference files inside `write-plan` or separate skills; whether activation uses repo paths, ticket text, or a human-confirmed surface list; whether the first release covers UI only or UI, API, and data together; how the plan checker handles a change with no shared primitives; whether API and data lenses deliver the same reuse value as the observed UI skills. What would change the ranking: if lens selection cannot be made reliable without a human round, if API/data planning evidence stays adjacent rather than direct, or if adding lenses makes the plan template too large, fall to candidate 2 or 3.

### 2. Pilot a UI planning lens only

- **Outcome:** `write-plan` runs one UI lens when the ticket touches rendered UI. The plan includes a primitive inventory check, reused primitives with paths, missing or extended primitives as first plan slices with the target repo's own test and docs expectations, and state coverage for loading, empty, and error.
- **Evidence:** The strongest comparable evidence is UI-specific (`plan-ui-change`, `my-web-plan`, `plan-components`). Pokedojo's mandatory primitive-first rules and UI plans provide the concrete behavior. `review-change` already names UI-adjacent risks but has no planning counterpart.
- **Impact:** medium. Solves the highest-frequency concrete defect first and tests the lens shape before extending it.
- **Confidence:** medium-high (uncalibrated). UI reuse-first planning is directly documented in three comparables and pokedojo.
- **Effort:** small to medium. One lens reference, one template addition, one plan-checker check, and docs and eval updates.
- **Risk:** low to medium. Could overfit to pokedojo or a React/Tailwind inventory and leave API and data gaps untouched.
- **Reversibility:** high. One lens and one check are easy to revise or extend.
- **Unknowns:** whether a single UI lens proves the meta-lens mechanism or just adds a UI checklist. What would change the ranking: if the user wants to validate one lens before committing to shared taxonomy, raise this above candidate 1.

### 3. Add a reuse and missing-primitive check without new lens files

- **Outcome:** The `write-plan` template requires a reuse inventory and a list of missing shared pieces, and the `challenge-artifact` plan checklist fails a plan that proposes new shared primitives or abstractions without citing existing inventory. No separate lens files or selection rule.
- **Evidence:** `skills/sdlc/write-plan/SKILL.md:78-112` lacks reuse fields and `skills/sdlc/challenge-artifact/references/plan.md` lacks a reuse check. Tessl and dotnet skills show that an inventory step and reuse table are enough to change planning behavior; ECC `change-impact` and `database-migration-plan` show existing-surface analysis for interfaces and schemas; the EveryInc personas show selection logic is a separate concern.
- **Impact:** medium. Cheaply enforces the primitive-first rule on every plan without building a lens system.
- **Confidence:** high (uncalibrated). The template and checklist gaps are directly visible; the outcome is small and testable.
- **Effort:** small. Edit one skill template, one checklist reference, docs, and tests.
- **Risk:** low. Mostly documentation and checker wording; risk is a plan that adds empty reuse boilerplate to satisfy the checker.
- **Reversibility:** high. Small doc and test changes.
- **Unknowns:** whether a generic reuse section is enough for API and data surfaces or becomes vague without a surface-specific lens. What would change the ranking: if a small enforcement change proves enough in use, skip the lens system.

## Ranking

1. **Candidate 1: conditional task-surface planning lenses.** Highest impact because it matches the user's stated goal and closes both the planning guidance and checker gap. Its UI evidence is strong and its API/data evidence is adjacent, and it has the most cross-skill cost if shared vocabulary is included, so plan it with explicit slices and stop points.
2. **Candidate 2: UI lens pilot.** Best smaller step if the user wants to validate the lens shape before generalizing. It delivers most of the pokedojo value and is easy to extend.
3. **Candidate 3: reuse check only.** Smallest and safest, but it is enforcement without the adaptive planning guidance the idea is about.

Evidence that would change the order: a decision to validate the mechanism cheaply favors candidate 2; a finding that plan skills should stay surface-agnostic makes candidate 3 the only safe first move; a decision that API and data reuse pain is already high keeps candidate 1 first.

## Duplicates and already-solved work

No open issue, PR, discovery, ADR, or shipped skill covers task-surface planning lenses or a plan-level primitive reuse check as of 2026-12-23. Issue #51 and issue #49 cover SDLC diagrams; issue #38 covers skills CLI installation; PR #2 is Renovate. ADR 0019 defines multi-lens review but not planning lenses, so candidate 1 would extend the accepted lens model rather than supersede it.

## Alternatives and non-goals

- **Make every plan skill surface-specific.** Rejected as the primary approach: it duplicates lifecycle mechanics across UI, API, and data skills and fragments the human gate and report contract.
- **Fold review lenses into planning.** Rejected: review lenses find defects in a diff; planning lenses must surface missing building blocks and behavior before a diff exists.
- **Let the agent invent a design system in each feature.** Explicitly out of scope and the failure mode the idea targets.
- **Auto-implement missing primitives during planning.** Out of scope: planning produces slices and decisions, not code.
- **Require Figma, Storybook, or a specific component library.** Out of scope as hard dependencies; lenses should read whatever inventory the repo actually has.

## Assumptions and open questions

- Assumption: the right first surfaces are UI, API, and data, but the exact set is a planning decision. Validation: resolve during planning or select the UI pilot.
- Assumption: shared lens names across `write-plan` and `review-change` are useful, but coupling the two skills may be unnecessary. Validation: test whether shared wording helps without forcing identical checklists.
- Assumption: the plan checker should verify cited reuse evidence rather than require a rigid section. Validation: plan the check wording and tests.
- Open question: should lens selection be inferred from repo paths and ticket text, confirmed with the human in a grilling round, or both?
- Open question: should missing primitives be one slice per primitive or grouped by primitive layer?
- Open question: how should small tickets avoid lens ceremony while still checking reuse?

## Selection

On 2026-12-23 the human selected candidate 1, conditional task-surface planning lenses, and the backlog ticket https://github.com/cdierkens/skills/issues/55 was created. The ticket has no stage label; planning starts only when a human pulls it into planning.
