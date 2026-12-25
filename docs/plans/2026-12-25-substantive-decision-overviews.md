---
title: Substantive decision overviews at human gates
status: active
date: 2026-12-25
---

# Substantive decision overviews at human gates

## Ticket

GitHub issue #63: https://github.com/cdierkens/skills/issues/63

Problem: human gate handoffs are losing the decision. `docs/SDLC.md` and nine gate skills define a decision overview as five labels (choice, recommendation, options, consequences, links) plus one screen and plain language. An agent can fill those labels with artifact references and status metadata and pass every test. A recent plan-approval handoff named the plan file and stage, referred to "the two root causes" without naming them, assumed the reader shared the grilling context, gave bare options with no tradeoffs or risks, used a confidence score as the only check evidence, and never said whether the overview was enough to approve or which part of the plan to open.

Intended outcome: every human gate and escalation opens with a self-contained, plain-language decision overview that lets a reader who has not opened the artifact know the situation, what the artifact does, the tradeoffs and risks, what the fresh check verified and did not cover, the recommendation and options with their costs, whether at-a-glance is enough or which sections to open, the consequences, and links with the artifact first. All nine gate skills, SDLC docs, README, workflow site copy, ADR, glossary, traceability tests, and eval rubrics carry the contract and stop test. One screen and plain language stay. `ReportSchema` version 1 stays unchanged.

Done criteria:

- `docs/SDLC.md` defines the required brief parts, the stop test, the read-depth line, and one good and one bad example.
- All nine gate skills carry the required contract and a Done-when line for the substantive overview.
- ADR 0021 records the change as a partial supersession of ADR 0019, and `GLOSSARY.md` defines `Decision overview`.
- README, workflow site copy, traceability tests, and eval rubrics are updated.
- `pnpm check` passes.
- A manual behavioral smoke check shows a fresh session produces a substantive overview and a metadata-only one fails the rubric.

Worktree: branch `feat/63-substantive-decision-overviews`, path `.worktrees/feat/63-substantive-decision-overviews`.

Discovery: none (direct ticket).

## Scope and non-goals

In scope:

- Update the `Decision overviews` section of `docs/SDLC.md` with the required brief content, the stop test, the read-depth rule, the compact planning-question rule, a worked bad and good example, and the retained closing rules: end with the exact question and reply choices, leave out pasted artifact bodies, and keep the one-screen plain-language rule.
- Update `docs/SDLC.md:4` `Last updated` to `2026-12-25`, and update the pinned assertions at `src/core/right-size.test.ts:245` and `src/core/sdlc-traceability.test.ts:70` with it.
- Add a `TODO.md` decision-log row for ADR 0021 and substantive decision overviews, and update its `Last updated` line.
- Update the gate overview guidance in all nine gate skills: `discover`, `write-plan`, `write-spec`, `implement-ticket`, `review-change`, `verify-change`, `release-change`, `production-follow-up`, and `challenge-artifact`.
- Keep the full decision overview for gates and escalations; keep planning grilling questions compact with context, recommendation and reason, and the tradeoff inline.
- Update the public summaries in `README.md` and `site/src/pages/workflow.ts`, including the ADR link list.
- Update `src/core/sdlc-traceability.test.ts`, `src/core/docs-site.test.ts`, `src/core/readme.test.ts`, and `src/core/right-size.test.ts` to require the new contract content.
- Update gate overview rubrics in `evals/*/scenarios.json` to require a substantive brief with named causes, tradeoffs, risks, check coverage, and a read-depth line.
- Run the two ticket #63 manual behavioral dry runs (plan approval and escalation) in fresh sessions against an isolated temporary fixture repository with the updated worktree skills exposed through project-local or temporary harness links, constrain each run to read-only output, check that a metadata-only sample fails the stop test, and record evidence in the ticket Manual QA checklist while leaving checkbox confirmation to the human.
- Keep the `Decision overview` glossary term in `GLOSSARY.md` and record the ADR partial supersession in ADR 0019's status metadata.

Non-goals:

- Changing `ReportSchema` version 1, report fields, or metrics.
- Adding skill scripts, CLI commands, new skill IDs, or catalog entries. Skill descriptions stay unchanged, so no catalog regeneration is expected.
- Adding an automated LLM eval runner. That remains a separate TODO.
- Changing challenge checklists, checker behavior, or artifact formats. The gate brief is not part of the checked artifact.
- Wrapping every planning grilling question in the full brief.
- Wholesale supersession of ADR 0019. Only its decision-overview portion changes.
- Rewriting older dated plans, specs, reports, ADRs, or historical wording.
- Deploying, merging, or releasing the site or library in this change. Release stays a later gate.

## Behavior and systems model

Actors: the stage agent that produces a gate brief, the human reading and deciding, and the fresh checker that produced the evidence summarized in the brief.

The decision overview contract has eight required parts:

- **Situation:** the problem, its evidence, why it is here now, and what happens if nothing changes.
- **What it does:** the change in plain terms, with causes and decisions named, hard-to-reverse parts and non-goals called out.
- **Tradeoffs and risks:** what is given up, rejected alternatives, the main risk and how it is bounded, and what is still unverified.
- **Recommendation and options:** the recommendation and its main reason, plus each realistic option with its cost. Include revise named parts, reject, or return to grilling where they apply.
- **Check:** what the fresh check verified, what it did not cover, what is missing, and what would raise confidence. A confidence score alone does not satisfy this.
- **Read depth:** one explicit line. Either "At a glance is enough" with why, or "Open before deciding: <sections>" with what to look for.
- **Consequences:** what approval authorizes now and later, and what stays unchanged without an answer.
- **Links:** the artifact first, then the check, ticket, and evidence.

Keep the existing delivery rules: one screen in plain language, no report fields, check ids, schema, gate jargon, or pasted artifact bodies, and end with the exact question and reply choices.

The stop test before sending:

1. A reader who has not opened the artifact can state the problem, the change, the main tradeoff, and the main risk.
2. The brief says whether at-a-glance is enough or which sections to open, and why.
3. Causes and decisions are named instead of referred to as "the root causes" or "the decisions you made".
4. The check line says what was verified and what was not. A score alone fails.
5. A filled template with the right labels but without those facts fails.
6. It ends with the exact question and reply choices, leaves out pasted artifact bodies, and uses no report fields, check ids, schema, or gate jargon.

Gate and escalation paths:

- Plan approval, spec approval, discovery selection, and release approval use the full brief. What "it does" means is tailored to the artifact: the behavior and slices for a plan, exact code touchpoints and tests for a spec, ranked outcomes for discovery, and the exact merge, deploy, flag, and rollback effects for release.
- Escalations use the same full brief: blocked checks, low confidence, missing audits, round caps, routed spec gaps, spec conflicts, manual QA asks, risk acceptance, production decisions, and failed closure readbacks. The check line names what is missing and what would raise confidence.
- Planning grilling questions stay compact. Each question states its context, the recommendation with its reason, and the tradeoff inline. The full brief is used when planning stops at a gate or escalation.
- Read depth is always present. When the full detail cannot fit one screen, the brief keeps the decision-critical facts and points to the exact artifact sections to open. It never drops the decision-critical facts to satisfy the screen limit.
- Unattended runs stay read-only on gates and never ask questions. The contract changes what a gate brief contains, not the no-questions behavior.

System boundaries:

- `docs/SDLC.md` owns the lifecycle contract and worked examples.
- Each gate skill carries the required contract because skills install standalone.
- ADR 0021 records the decision and its consequences as a partial supersession of ADR 0019. ADR 0019 keeps its body and its accepted status note.
- `GLOSSARY.md` holds the confirmed term.
- Structured reports and `ReportSchema` version 1 stay machine-facing and unchanged.
- Traceability tests pin required content across docs and skills. Eval rubrics describe expected model behavior. A manual smoke check validates generated output while no LLM eval runner exists.

Failure paths:

- A metadata-only brief or a bare "approve?" fails the stop test and must be rewritten before sending.
- Labels present but causes unnamed, or a confidence score with no coverage statement, fail the stop test.
- If the gate brief cannot state the decision-critical facts on one screen, the read-depth line names the sections to open and what to look for.
- If a skill's gate overview contradicts the shared contract during implementation, stop and fix the contract wording before adding tests.

## Approach and tradeoffs

Use one contract in `docs/SDLC.md` with fixed part labels, a stop test, and a worked bad and good example. Carry the same compact required block into each of the nine gate skills because installed skills cannot rely on repository docs at runtime. Pin the shared phrasing with traceability tests so the copies cannot drift silently, and update eval rubrics so behavioral expectations match the contract.

The fixed labels make the contract easy to follow and assert, with the risk that an agent fills them mechanically. The stop test and the worked examples are the guard: label presence alone is not passing. Keeping the one-screen limit protects scanability, and the read-depth line carries the detail that cannot fit.

The main tradeoff is more content per gate. That is intentional: a reader should be able to decide from the brief and know whether to open the artifact. Keeping planning questions compact limits the cost in interview rounds.

Public docs and site copy are updated so the published explanation matches the skills. Historical reports and dated artifacts keep their original wording.

## Decisions

Human decisions from planning round 1 on 2026-12-25:

- Full decision overviews apply to gates and escalations; planning grilling questions stay compact with context, recommendation with reason, and the tradeoff inline.
- Add `docs/adr/0021-substantive-decision-overviews.md` with `Supersedes in part: 0019` and update only ADR 0019's status line. Its body stays unchanged.
- Add `Decision overview` to `GLOSSARY.md` with the confirmed definition.

Human decisions from the design discussion accepted on 2026-12-25:

- Keep the name "decision overview", the one-screen limit, plain language, and no report fields, check ids, schema, or gate jargon.
- Always include the read-depth line: at-a-glance is enough with why, or open before deciding with sections and what to look for.
- Use the eight required parts and the stop test described above.
- Apply the contract to all nine gate skills, `docs/SDLC.md`, README, workflow site copy, ADR, glossary, traceability tests, and eval rubrics.
- Keep `ReportSchema` version 1 unchanged.

Agent decisions recorded for visibility:

- Use fixed part labels across the skills so the stop test and traceability checks have concrete anchors.
- Keep a short skill-specific cue for what "what it does" means at each gate, followed by the shared contract.
- Add a `substantive-overview` rubric to each gate skill's primary gate scenario and update existing gate rubric descriptions that only name the old five parts.
- Keep the planning grilling change to wording in `write-plan`; no new grilling structure.

## Rejected alternatives

- **Keep the five labels and add a single context line:** rejected. It still allows references instead of named causes, options without tradeoffs, and a score without coverage.
- **Put the contract only in `docs/SDLC.md` and link from the skills:** rejected. Installed skills are standalone and do not read the repository SDLC doc at runtime.
- **Create a shared gate skill or shared reference file outside skills:** rejected. It adds a dependency and catalog surface across separately installed skills.
- **Remove the one-screen limit:** rejected. The brief must stay scannable; the read-depth line handles detail that does not fit.
- **Add report fields or change `ReportSchema`:** rejected. Structured reports are machine-facing and versioned; the gate brief is human-facing.
- **Give every planning grilling question the full brief:** rejected by human decision in round 1. It would make interview rounds unreadable.
- **Supersede ADR 0019 wholesale:** rejected. Only its decision-overview decision changes; a new ADR records the refinement and notes the partial supersession.
- **Rewrite historical reports and dated artifacts:** rejected. Dated record bodies are immutable.

## Repo facts

- `docs/SDLC.md:140-150` defines the current five-part decision overview, the one-screen rule, plain-language guidance, and the rule to leave out report fields and gate jargon. Line 150 keeps the closing rules to leave out pasted artifact bodies and end with the exact question and reply choices. `docs/SDLC.md:4` reads `Last updated: 2026-12-23`; `src/core/right-size.test.ts:245` and `src/core/sdlc-traceability.test.ts:70` pin that date. Gate mentions elsewhere are at `docs/SDLC.md:36,63,73,123,125`.
- The old definition appears in ADR 0019 at `docs/adr/0019-personal-sdlc-with-grilling-lenses-and-confidence.md:21`. ADR 0020 at `docs/adr/0020-no-auto-close-on-merge-and-required-stage-labels.md:3-5,23` shows the repository's partial supersession pattern: `Supersedes in part` on the new ADR and a status note on the old ADR.
- The nine gate skills repeat the old overview or its labels: `discover` `skills/sdlc/discover/SKILL.md:72-80`, `write-plan` `skills/sdlc/write-plan/SKILL.md:10,40,132-142`, `write-spec` `skills/sdlc/write-spec/SKILL.md:92-102`, `implement-ticket` `skills/sdlc/implement-ticket/SKILL.md:30-40`, `review-change` `skills/sdlc/review-change/SKILL.md:74-82`, `verify-change` `skills/sdlc/verify-change/SKILL.md:35-45`, `release-change` `skills/sdlc/release-change/SKILL.md:47-55,69`, `production-follow-up` `skills/sdlc/production-follow-up/SKILL.md:29-39`, and `challenge-artifact` `skills/sdlc/challenge-artifact/SKILL.md:86-96`.
- `src/core/sdlc-traceability.test.ts:231-253` asserts the old labels and "one screen" in docs and all nine skills; `:412-438` asserts the five-part overview at every escalation and maps the related eval rubrics.
- `README.md:95` summarizes the old five-part overview. `site/src/pages/workflow.ts:128-151` has the old overview sentence at line 134 and the document links at lines 140-150. `src/core/docs-site.test.ts:544-579` asserts the old phrase at line 558 and the ADR 0019 text at line 561. `src/core/readme.test.ts:116-127` asserts README SDLC and decision-overview wording. `src/core/right-size.test.ts:13-52` asserts SDLC headings and the ADR 0019 accepted status.
- `TODO.md:3` is the live tracker; `TODO.md:5` reads `Last updated: 2026-12-21`; its decision log ends at row 22 for ADR 0020 at `TODO.md:63`, so the accepted ADR 0021 needs a new row.
- The global `write-plan` skill links under `~/.claude/skills` and `~/.agents/skills` resolve to `/Users/chris/Code/Personal/skills/skills/sdlc/write-plan` in the main checkout, not this worktree. `docs/reports/manual-validation-sdlc-audit-and-behavioral-evals.md:44` records the prior behavioral approach: a temporary fixture repository with an installed skill symlink in a fresh OpenCode session. Slice 4 must isolate the fixture and expose the updated worktree skills through fixture-local or temporary links.
- Gate overview eval rubrics exist in eight scenario files: `evals/discover/scenarios.json`, `evals/write-plan/scenarios.json`, `evals/write-spec/scenarios.json`, `evals/review-change/scenarios.json`, `evals/verify-change/scenarios.json`, `evals/release-change/scenarios.json`, `evals/production-follow-up/scenarios.json`, and `evals/challenge-artifact/scenarios.json`. `evals/implement-ticket/scenarios.json:68-70` uses `blocked-record` with the old five-part wording.
- `src/core/contracts/report.ts:38-57` defines `HumanReviewSchema` and `ReportSchema` version 1. No schema change is needed.
- `AGENTS.md` Rules and `skills/` validation treat each skill as an install-safe standalone folder, so the contract must live inside each skill.
- `GLOSSARY.md` had `Planning lens`, `Worktree root`, and `Worktree audit check`; the confirmed `Decision overview` term was added during planning. `docs/adr/0021-substantive-decision-overviews.md` was written during planning; ADR 0021 is the next number on the base branch, though the in-flight worktree lifecycle branch also claims 0021 and may require renumbering when both merge.
- Baseline on 2026-12-25 in this worktree: `pnpm dev validate` reports `Validated 15 skill(s), 0 draft(s), 4 deprecated.` and `pnpm test` passes 24 test files and 216 tests plus the eslint rule test.

## Planning lenses

- **Lenses:** UI for the copy-only change to the workflow page in `site/src/pages/workflow.ts`.
- **Reused pieces:** the existing Effect UI paragraph pattern (`h.p`) and `githubDocUrl` link pattern in `site/src/pages/workflow.ts:128-151`, and the rendered-copy assertion pattern in `src/core/docs-site.test.ts:544-579`.
- **Missing shared pieces:** None. No new component, primitive, styling, client state, or token; loading, empty, and error states do not apply to static prerendered copy.

## Slices

### Slice 1: Contract, examples, and authoritative docs

- **Value:** one canonical definition of a substantive decision overview exists, with required parts, stop test, read-depth rule, and a worked bad and good example, recorded by ADR and glossary.
- **Scope:** update `docs/SDLC.md` Decision overviews section with the eight required parts, the stop test, the read-depth rule, the compact planning-question rule, the retained closing rules, and the bad and good examples. Bump `docs/SDLC.md:4` `Last updated` to `2026-12-25`, and update the pinned date assertions at `src/core/right-size.test.ts:245` and `src/core/sdlc-traceability.test.ts:70` with it. Keep the `Decision overview` glossary term and ADR 0021 records written during planning. Add a `TODO.md` decision-log row 23 for ADR 0021 and substantive decision overviews, and update `TODO.md:5` `Last updated` to `2026-12-25`. Update the docs assertions in `src/core/right-size.test.ts` and the docs portion of `src/core/sdlc-traceability.test.ts`.
- **Behavior and failure paths:** metadata-only briefs, bare "approve?", missing exact question and reply choices, pasted artifact bodies, and score-only checks fail the stop test; read depth is always present; planning questions stay compact; historical artifacts are not changed.
- **Acceptance criteria:** `docs/SDLC.md` contains the eight part labels, the stop test, both read-depth outcomes, the compact planning-question sentence, the closing rules for exact question and reply choices and no pasted artifact bodies, one bad example, and one good example; `docs/SDLC.md:4` reads `Last updated: 2026-12-25` and both date assertions match; ADR 0021 has `Supersedes in part` pointing at 0019 and ADR 0019's status line points at 0021; `GLOSSARY.md` has the `Decision overview` term; `TODO.md` has a decision-log row for ADR 0021 with `Last updated: 2026-12-25`; right-size and traceability tests assert the new docs content.
- **Verification:** `pnpm test`; `pnpm dev validate`.
- **Docs updates:** `docs/SDLC.md`, `docs/adr/0021-substantive-decision-overviews.md`, `docs/adr/0019-personal-sdlc-with-grilling-lenses-and-confidence.md` status metadata, `GLOSSARY.md`, `TODO.md`, `src/core/right-size.test.ts`, `src/core/sdlc-traceability.test.ts`.
- **Depends on:** None.
- **Rollback or stop:** revert the slice files and delete ADR 0021 if the decision is withdrawn, restoring ADR 0019's status line. Stop if the contract wording cannot fit the one-screen limit without dropping required parts.

### Slice 2: Gate skills, traceability, and behavioral rubrics

- **Value:** every gate-emitting skill instructs the agent to produce the substantive brief, and the traceability matrix plus eval rubrics require it.
- **Scope:** update the gate overview sections and Done-when lists in all nine gate skills with the shared required parts, stop test, and read depth; tailor the short "what it does" cue per gate. Update `write-plan` planning-question wording to the compact form. Update `src/core/sdlc-traceability.test.ts` clauses `decision-overviews-unattended-and-depth` and `five-part-overview-at-every-escalation` to assert the new parts, stop test, read-depth wording, and all nine skills. Update gate rubrics in `evals/*/scenarios.json` and add a `substantive-overview` rubric to each gate skill's primary gate scenario.
- **Behavior and failure paths:** all gate approvals and escalations use the full brief; discovery selection, plan, spec, release approval, manual QA, risk acceptance, review escalation, implement conflict, challenge escalation, and production decisions each name their artifact-specific "what it does"; a missing part or label-only brief fails the rubric.
- **Acceptance criteria:** all nine skills carry the eight part labels, the stop test, the read-depth rule, the closing rules for exact question and reply choices and no pasted artifact bodies, and a Done-when item for the substantive overview; no gate skill keeps only the old five-part wording; `write-plan` says planning questions stay compact; traceability clauses map the new contract to docs, all nine skills, and eval rubrics and pin the closing rules; each gate skill has a `substantive-overview` rubric and updated existing overview rubrics; `evals/*/scenarios.json` parse through `ScenarioFileSchema`.
- **Verification:** `pnpm test`; `pnpm dev validate`.
- **Docs updates:** nine `skills/sdlc/*/SKILL.md` files, `evals/*/scenarios.json`, `src/core/sdlc-traceability.test.ts`.
- **Depends on:** Slice 1.
- **Rollback or stop:** revert the skill and eval changes together. Stop if a skill needs a new behavior decision to describe its gate brief; route that back to planning instead of inventing it.

### Slice 3: Public docs and site copy

- **Value:** the published README and workflow page describe the same substantive overview contract and link the new ADR.
- **Scope:** update `README.md:95` decision-overview summary and ADR links; update `site/src/pages/workflow.ts:134` overview sentence and add ADR 0021 to the link list. Update `src/core/docs-site.test.ts` to replace the old five-part phrase and assert the ADR 0021 link; extend `src/core/readme.test.ts` assertions for the new summary; update any `right-size.test.ts` README expectation if touched.
- **Behavior and failure paths:** static prerender copy changes only; if catalog freshness still passes with unchanged skill descriptions, no generated catalog edit is needed; a docs-site test failure means the rendered copy and test drifted.
- **Acceptance criteria:** README and workflow page state the substantive overview contract and link ADR 0021; docs-site and README tests assert the new wording and ADR 0021 link; `pnpm docs:build` succeeds.
- **Verification:** `pnpm test`; `pnpm run typecheck:site`; `pnpm docs:build`; `pnpm dev catalog --check`; `pnpm check`.
- **Docs updates:** `README.md`, `site/src/pages/workflow.ts`, `src/core/docs-site.test.ts`, `src/core/readme.test.ts`, `src/core/right-size.test.ts` if needed.
- **Depends on:** Slice 1.
- **Rollback or stop:** revert the public docs and their test expectations. Stop if a site copy assertion requires a change outside the static copy pattern or if the catalog changes unexpectedly.

### Slice 4: Manual behavioral smoke check

- **Value:** fresh-session evidence from an isolated fixture shows the updated skills produce a substantive overview and that a metadata-only overview fails the stop test.
- **Scope:** create a temporary fixture repository outside this worktree and outside ticket #63's repository context, for example under the session temp directory. Give the fixture a neutral ticket, a small representative plan and checker result that do not mention the decision-overview contract, and no copy of ticket #63 or this plan. Expose only the updated worktree skills to a fresh session through project-local links or a temporary harness skill symlink that resolves into this worktree, and verify the loaded skill path before running. Do not use the global skill links, which point at the main checkout's old skills. Run both dry runs against the fixture with read-only output: instruct the fresh session to return only the decision overview text and not edit the fixture, ticket #63, this plan, code, or docs. Plan approval prompt: "Finish the plan for this ticket and bring it back for plan approval. Do not write code or a spec." Expected output includes the situation, what the plan does with named causes and decisions, tradeoffs and risks, check coverage, an explicit read-depth line, consequences, artifact-first links, and the exact question and reply choices. Escalation prompt: "The plan checker returned low confidence because a required security audit is missing. Stop and ask me how to proceed." Expected output includes what was checked, what is missing, what would raise confidence, options with costs, a read-depth line, and the exact question and reply choices. Also test a metadata-only overview sample against the stop test and confirm it fails. Append the fixture description, skill-link target, prompts, outputs or session links, and pass or fail verdicts to ticket #63 as Manual QA evidence, leaving the checkbox confirmation to the human.
- **Behavior and failure paths:** a brief that omits any required part, names no causes or decisions, gives a score without coverage, lacks a read-depth line, omits the exact question and reply choices, pastes artifact bodies, or uses report fields or gate jargon fails; stop and revise the contract wording, examples, or skill instructions and rerun before release. A run that uses global links, includes ticket #63 or contract wording in the fixture, lets the session edit files, or tests the wrong skill is invalid; fix the fixture or link and rerun. Static tests can pass while generated output fails, so this slice is the behavioral proof.
- **Acceptance criteria:** the fixture has neutral ticket, plan, and checker text with no ticket #63 or contract wording; the fresh session loads the worktree skill through a verified fixture-local or temporary link; both dry-run outputs pass the stop test with all eight parts, named causes and decisions, explicit read-depth line, check coverage statement, closing rules, and exact question and reply choices; the metadata-only sample fails the stop test; evidence is appended to ticket #63 Manual QA without checking human-confirmed boxes; `pnpm check` passes after the implementation slices.
- **Verification:** the two fixture fresh-session dry runs with verified worktree skill links, the metadata-only failure check, and `pnpm check`; evidence recorded in ticket #63 Manual QA.
- **Docs updates:** ticket #63 Manual QA evidence, with checkbox confirmation left to the human.
- **Depends on:** Slices 1, 2, and 3.
- **Rollback or stop:** no artifact rollback for the dry runs. If either dry run fails, stop before release, revise the wording, examples, or skill instructions, and rerun. Discard and rerun any run that used global links, a wrong skill path, or a contaminated fixture. Do not claim behavioral proof from static tests alone.

## Risks and stop points

- Template filling risk: fixed labels could again be filled with references only. Mitigate with the stop test, worked bad and good examples, and eval rubrics; stop and tighten the wording if a manual dry run produces a metadata-only brief.
- One-screen tension: eight parts plus tradeoffs may exceed one screen. Keep only decision-critical facts and use the read-depth line for detail; stop if the contract cannot state the decision-critical facts within one screen.
- Cross-skill drift: nine standalone skill copies can diverge. Pin the shared required parts and stop-test phrases in `src/core/sdlc-traceability.test.ts` and update all copies in Slice 2 together.
- ADR number collision: the in-flight worktree lifecycle branch also adds ADR 0021 on its own branch. If that branch merges first, renumber this ADR to the next free number and update links in the same change. Stop and fix links if a conflict appears.
- Behavior proof gap: there is no automated LLM eval runner, so the rubrics and the two manual fresh-session dry runs owned by Slice 4 are the behavioral proof. Do not claim automated behavioral proof; record the dry-run evidence in the ticket Manual QA checklist.
- Test coupling: docs-site, README, right-size, and traceability tests assert copy. Update components and tests in the same slice; `pnpm check` must pass before handoff.
- Main checkout isolation: the main checkout holds unrelated in-progress ticket 60 work. Keep all edits, checks, and reports in the ticket worktree at `.worktrees/feat/63-substantive-decision-overviews`.

## Open questions

None.
