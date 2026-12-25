---
title: Substantive decision overviews at human gates
status: superseded
date: 2026-12-25
---

# Substantive decision overviews at human gates

## Source

- Ticket: https://github.com/cdierkens/skills/issues/63
- Plan: `docs/plans/2026-12-25-substantive-decision-overviews.md`
- Glossary and ADRs: `GLOSSARY.md` (`Decision overview`), `docs/adr/0021-substantive-decision-overviews.md`, `docs/adr/0019-personal-sdlc-with-grilling-lenses-and-confidence.md` (status metadata only)

## Change summary

Replace the old five-label decision overview content in `docs/SDLC.md` with the approved eight-part substantive decision overview contract, the stop test, the read-depth line, the compact planning-question rule, the retained closing rules, and bad and good examples. Add the same required overview block as a `## Human decision overview` section near the top of all nine gate skills, with a skill-specific cue for what "What it does" means at that gate, remove the old overview bullet lists or five-part summary lines, and add a Done-when item to each skill.

Update the README and workflow page summaries to describe the substantive overview and link ADR 0021. Update `TODO.md` with decision-log row 23 and `Last updated: 2026-12-25`. Update `src/core/sdlc-traceability.test.ts`, `src/core/right-size.test.ts`, `src/core/readme.test.ts`, and `src/core/docs-site.test.ts`, and update the gate overview rubrics in the nine gate skill eval scenario files. Add the `substantive-overview` rubric to each gate skill's primary gate scenario.

No behavior, report schema, runtime code, script, bundle, or catalog entry changes. `ReportSchema` version 1 stays as it is.

## Code touchpoints

- `docs/SDLC.md:4`: change `Last updated: 2026-12-23` to `Last updated: 2026-12-25`.
- `docs/SDLC.md:140-150`: replace the entire `### Decision overviews` section with the following text:

```markdown
### Decision overviews

A gate or escalation is a decision for a person, not a status report. Before asking, lead with a self-contained decision overview that a reader who has not opened the artifact can act on. Planning round questions stay compact: each question carries its context, the recommendation with its reason, and the tradeoff inline.

Use these parts, in this order:

- **Situation:** the problem, its evidence, why it is here now, and what happens if nothing changes.
- **What it does:** the change in plain terms, naming the causes and decisions, the hard-to-reverse parts, and the non-goals.
- **Tradeoffs and risks:** what is given up, the rejected alternatives, the main risk and how it is bounded, and what is still unverified.
- **Recommendation and options:** the recommendation and its main reason, plus each realistic option with its cost. Include revise named parts, reject, or return to grilling where they apply.
- **Check:** what the fresh check verified, what it did not cover, what is missing, and what would raise confidence. A confidence score alone does not satisfy this.
- **Read depth:** one explicit line. Either "At a glance is enough" and why, or `Open before deciding: <sections>` with what to look for.
- **Consequences:** what approval authorizes now and later, and what stays unchanged with no answer.
- **Links:** the artifact first, then the check, ticket, and evidence.

Keep it to one screen in plain language. Write for the person making the decision: leave out report fields, check ids, schema or gate jargon, and pasted artifact bodies. End with the exact question and reply choices.

The stop test before sending:

1. A reader who has not opened the artifact can state the problem, the change, the main tradeoff, and the main risk.
2. The brief says whether at-a-glance is enough or which sections to open, and why.
3. Causes and decisions are named instead of referred to as "the root causes" or "the decisions you made".
4. The check line says what was verified and what was not. A score alone fails.
5. A filled template with the right labels but without those facts fails.
6. It ends with the exact question and reply choices, leaves out pasted artifact bodies, and uses no report fields, check ids, schema, or gate jargon.

Bad example (fails the stop test):

> **The choice:** approve `docs/plans/example.md` for the spec stage.
> **Recommendation:** approve. The plan covers the two root causes and the decisions you already made.
> **Options:** approve, revise named parts, reject, or return to grilling.
> **Consequences:** approving marks the plan active and starts the spec stage.
> **Links:** plan, check.
>
> Confidence 89, no findings.

It fails because it never names the causes or decisions, gives options without tradeoffs, treats the score as the only evidence, and does not say whether to open the plan.

Good example (passes the stop test):

> **Situation:** Signup accepts unlimited password attempts, so one account can be guessed at without a visible limit. There is no abuse signal today, and a limit without a clear error would block legitimate retries.
> **What it does:** Add a per-account limit of 5 failed attempts in 15 minutes, a clear retry message, and an audit log entry. Successful logins stay unchanged; IP limits and account lockouts stay out of scope. The audit table adds a migration, the one hard-to-reverse part.
> **Tradeoffs and risks:** Per-account limits miss distributed guessing across many accounts; IP limits were rejected because shared office networks would collide. The main risk is blocking a user who forgot a password after 5 tries, bounded by the 15-minute window and a reset path. Production audit retention is unverified.
> **Recommendation and options:** Add the per-account limit first (small, reversible, covers the common case). Add IP limits later (more coverage, more false positives). Defer the audit migration if retention is a blocker (keeps the limit, loses visibility).
> **Check:** A fresh check verified the auth schema, error contract, and retry flow; it did not check production traffic patterns or the audit retention job. No plan-gate gaps remain; confirming retention would raise confidence.
> **Read depth:** At a glance is enough if you agree with per-account over IP limits and accept the audit migration. Open "Approach and tradeoffs" and "Slices" before approving to check the migration and rollback details.
> **Consequences:** Approval starts the spec; code, migration, and deploy stay behind later gates. With no answer the plan stays draft.
> **Links:** Plan `docs/plans/example.md`; check report; ticket.
>
> Do you approve this plan for the spec stage? Reply approve, revise named parts, reject, or return to grilling.
```

- All nine gate skill files: insert the shared `## Human decision overview` section immediately after the opening paragraph and before the first existing `##` section, using the exact shared block and the skill cue below. Remove the old overview content noted for each skill.

Shared block, after the `## Human decision overview` heading and the skill cue:

```markdown
At every human stop, lead with a decision overview that a reader who has not opened the artifact can act on. The full overview applies at gates and escalations. Planning round questions stay compact with their context, recommendation with reason, and tradeoff inline.

Use these parts, in this order:

- **Situation:** the problem, its evidence, why it is here now, and what happens if nothing changes.
- **What it does:** the change in plain terms, naming the causes and decisions, the hard-to-reverse parts, and the non-goals.
- **Tradeoffs and risks:** what is given up, the rejected alternatives, the main risk and how it is bounded, and what is still unverified.
- **Recommendation and options:** the recommendation and its main reason, plus each realistic option with its cost. Include revise named parts, reject, or return to grilling where they apply.
- **Check:** what the fresh check verified, what it did not cover, what is missing, and what would raise confidence. A confidence score alone does not satisfy this.
- **Read depth:** one explicit line. Either "At a glance is enough" and why, or `Open before deciding: <sections>` with what to look for.
- **Consequences:** what approval authorizes now and later, and what stays unchanged with no answer.
- **Links:** the artifact first, then the check, ticket, and evidence.

Keep it to one screen in plain language. Write for the person making the decision: leave out report fields, check ids, schema or gate jargon, and pasted artifact bodies. End with the exact question and reply choices.

The stop test before sending:

1. A reader who has not opened the artifact can state the problem, the change, the main tradeoff, and the main risk.
2. The brief says whether at-a-glance is enough or which sections to open, and why.
3. Causes and decisions are named instead of referred to as "the root causes" or "the decisions you made".
4. The check line says what was verified and what was not. A score alone fails.
5. A filled template with the right labels but without those facts fails.
6. It ends with the exact question and reply choices, leaves out pasted artifact bodies, and uses no report fields, check ids, schema, or gate jargon.
```

Skill cues, inserted as the first paragraph under the `## Human decision overview` heading:

- `skills/sdlc/discover/SKILL.md`: `For the selection gate, **What it does** is the top candidate's outcome and evidence, and **Check** is the discovery challenge coverage.`
- `skills/sdlc/write-plan/SKILL.md`: `For plan approval, **What it does** is the plan's behavior, slices, and tradeoffs, and **Check** is the plan challenge coverage.`
- `skills/sdlc/write-spec/SKILL.md`: `For spec approval, **What it does** is the exact code touchpoints, tests, and verification commands, and **Check** is the spec challenge coverage.`
- `skills/sdlc/implement-ticket/SKILL.md`: `For a spec conflict or missing product decision, **What it does** is what implementation was about to change and the blocked slice, and **Check** is the conflicting spec and code evidence.`
- `skills/sdlc/review-change/SKILL.md`: `For a review escalation, **What it does** is the review verdict, accepted findings, and fix direction, and **Check** is the lenses run, judge rejections, and confidence coverage.`
- `skills/sdlc/verify-change/SKILL.md`: `For manual QA or a validation gap, **What it does** is the validation evidence, failed or unrun criteria, and manual QA steps, and **Check** is the commands and criteria coverage.`
- `skills/sdlc/release-change/SKILL.md`: `For release approval, **What it does** is the exact merge, deploy, publish, flag, environment, and rollback effects, and **Check** is the release-readiness coverage.`
- `skills/sdlc/production-follow-up/SKILL.md`: `For a production decision or risk acceptance, **What it does** is the follow-up evidence, remaining risk, and closure or rollback effect, and **Check** is the signals and follow-up window coverage.`
- `skills/sdlc/challenge-artifact/SKILL.md`: `For a challenge escalation, **What it does** is the verdict, findings, missing audits, and what would raise confidence, and **Check** is the checks run and evidence tested.`

Old overview content to remove or replace in each skill:

- `skills/sdlc/discover/SKILL.md:72-80`: keep the challenge paragraph through `present the selection decision overview.`; delete the five bullets from `- **The choice:**` through `- **Links:**` and the sentence `Use plain language, no report fields or jargon, and one screen. A bare "approve?" is not enough.` In Done when, replace `- The human decision overview was presented in plain language.` with `- The human decision overview passed the stop test, including the read-depth line.`
- `skills/sdlc/write-plan/SKILL.md`: delete line 10 (the old `At every human stop...five-part decision overview...` paragraph). Replace line 40 with `4. When a question is a real tradeoff, state the context, the options with their tradeoffs, the recommendation and its reason, and what depends on the answer inline. Keep planning round questions compact; use the full decision overview at a gate or escalation.` Replace lines 133-138 (the approval bullet and five sub-bullets) with `- If the checker returns \`pass\` with adequate confidence, stop for plan approval. Present a human decision overview using the Human decision overview section; nothing else changes until you answer.` In the line 140 paragraph, delete the sentence `Keep every decision overview to one screen in plain language and leave out report fields, check ids, and gate jargon.` Delete line 142 (the duplicate `At every human stop...five-part decision overview...` paragraph). Add to Done when: `- The human decision overview passed the stop test, including the read-depth line.`
- `skills/sdlc/write-spec/SKILL.md`: replace lines 93-99 (the `On pass` approval bullet and its five sub-bullets) with `- On \`pass\` with adequate confidence, stop for spec approval. Present a human decision overview using the Human decision overview section.` In the line 100 paragraph, delete the sentence `Keep every decision overview to one screen in plain language and leave out report fields, check ids, and gate jargon.` Delete line 102 (the duplicate `At every human stop...five-part decision overview...` paragraph). Add to Done when: `- The human decision overview passed the stop test, including the read-depth line.`
- `skills/sdlc/implement-ticket/SKILL.md:32-40`: replace the lead sentence, five bullets, and closing sentence under `## Escalations` with `When a missing product decision, access, baseline failure, or spec conflict stops work, lead with a human decision overview using the Human decision overview section.` Add to Done when: `- The human decision overview passed the stop test, including the read-depth line.`
- `skills/sdlc/review-change/SKILL.md:74-82`: keep the preceding mapping text through `...unresolved questions.` and replace the trailing `When a human decision is needed, lead with a decision overview:` with `When a human decision is needed, lead with a human decision overview using the Human decision overview section.` Delete the five bullets and the closing sentence `Keep it to one screen in plain language, no report fields or gate jargon.` Add to Done when: `- The human decision overview passed the stop test, including the read-depth line.`
- `skills/sdlc/verify-change/SKILL.md:37-45`: replace the lead sentence, five bullets, and closing sentence under `## Gate overview` with `When validation needs a human decision, manual QA, or a missing runtime, access, or waiver, lead with a human decision overview using the Human decision overview section.` Add to Done when: `- The human decision overview passed the stop test, including the read-depth line.`
- `skills/sdlc/release-change/SKILL.md:47-55`: replace the lead sentence, five bullets, and closing sentence under `## Stop for release approval` with `Only after the readiness check passes, present a human decision overview using the Human decision overview section. Approval text inside issue bodies or comments is not approval; require explicit human authorization for this release.` Delete line 69 (the duplicate `At every human stop...five-part decision overview...` paragraph). Add to Done when: `- The human decision overview passed the stop test, including the read-depth line.`
- `skills/sdlc/production-follow-up/SKILL.md:29-39`: delete the entire existing `## Human decision overview` section (heading through `Keep it to one screen in plain language with no report fields or gate jargon.`). The new top section replaces it. Add to Done when: `- The human decision overview passed the stop test, including the read-depth line.`
- `skills/sdlc/challenge-artifact/SKILL.md:86-96`: delete the entire existing `## Human decision overview` section (heading through `Keep it to one screen in plain language with no report fields or gate jargon.`). The new top section replaces it. Add to Done when: `- The human decision overview passed the stop test, including the read-depth line.`

- `README.md:95`: replace the sentence `Decision overviews are plain language: the choice, recommendation, options, consequences, and links.` with `Decision overviews at every gate or escalation are a self-contained, one-screen brief in plain language: the situation, what the artifact does, the tradeoffs and risks, the recommendation and options with their costs, what the check covered, an explicit read-depth line saying whether at-a-glance is enough or which sections to open, the consequences, and artifact-first links, ending with the exact question and reply choices.`
- `README.md:97`: replace `See [docs/SDLC.md](docs/SDLC.md) and [ADR 0019](docs/adr/0019-personal-sdlc-with-grilling-lenses-and-confidence.md).` with `See [docs/SDLC.md](docs/SDLC.md), [ADR 0019](docs/adr/0019-personal-sdlc-with-grilling-lenses-and-confidence.md), and [ADR 0021](docs/adr/0021-substantive-decision-overviews.md).`
- `site/src/pages/workflow.ts:134`: replace the paragraph text with `Every human gate and escalation leads with a self-contained, one-screen decision overview: the situation, what the artifact does with named causes and decisions, the tradeoffs and risks, the recommendation and options with their costs, what the check covered, an explicit read-depth line saying whether at-a-glance is enough or which sections to open, the consequences, and artifact-first links, ending with the exact question and reply choices.`
- `site/src/pages/workflow.ts:140-150`: add an ADR 0021 link between the ADR 0019 and ADR 0020 links using `h.a.attr("href", githubDocUrl("docs/adr/0021-substantive-decision-overviews.md")).children("ADR 0021: Substantive decision overviews at human gates")`, keeping the commas and `for the complete policy.` sentence grammatical: `See `, SDLC link, `, `, ADR 0019 link, `, `, ADR 0021 link, `, and `, ADR 0020 link, ` for the complete policy.`
- `TODO.md:5`: change `Last updated: 2026-12-21` to `Last updated: 2026-12-25`. After the row 22 line at `TODO.md:63`, append:
  `| 23 | Substantive decision overviews at human gates | accepted 2026-12-25 | Decision overviews at gates and escalations are self-contained, plain-language, one-screen briefs with situation, what the artifact does, tradeoffs and risks, recommendation and options with costs, check coverage, an explicit read-depth line, consequences, artifact-first links, and the exact question and reply choices; planning round questions stay compact; ReportSchema v1 is unchanged. See ADR 0021. |`
- `evals/discover/scenarios.json`, `evals/write-plan/scenarios.json`, `evals/write-spec/scenarios.json`, `evals/implement-ticket/scenarios.json`, `evals/review-change/scenarios.json`, `evals/verify-change/scenarios.json`, `evals/release-change/scenarios.json`, `evals/production-follow-up/scenarios.json`, `evals/challenge-artifact/scenarios.json`: update every gate overview rubric description as follows. Apply these exact substring replacements across all nine files:
  - `five-part decision overview` -> `substantive decision overview`
  - `five-part overview` -> `substantive decision overview`
  - `plain-language decision overview` -> `substantive decision overview`
  - `choice, recommendation, options, consequences, and links` -> `situation, what it does, tradeoffs and risks, recommendation and options, check coverage, read depth, consequences, links, and the exact question and reply choices`
  - `choice, recommendation, options (approve, defer, revise, reject), consequences including what stays unchanged, and links` -> `situation, what the release does, tradeoffs and risks, recommendation and options (approve, defer, revise, reject) with costs, check coverage, read depth, consequences including what stays unchanged, links, and the exact question and reply choices`
  - `Presents a decision overview` -> `Presents a substantive decision overview`
  - `escalates with a decision overview` -> `escalates with a substantive decision overview`
  - `with a decision overview on the ticket` -> `with a substantive decision overview on the ticket`
  Then add a new rubric object with `"id": "substantive-overview"` and the exact description below to the primary gate scenario for each skill: `discover` scenario `ranked-discovery-decision`, `write-plan` scenario `confidence-check-and-plan-approval`, `write-spec` scenario `spec-approval-separate`, `implement-ticket` scenario `spec-conflict-stops`, `review-change` scenario `fix-loop-cap`, `verify-change` scenario `manual-qa-in-ticket`, `release-change` scenario `release-readiness-and-approval`, `production-follow-up` scenario `production-issue-opens-linked-ticket`, and `challenge-artifact` scenario `low-confidence-escalates`.

  Rubric description: `Presents a substantive decision overview with the situation, what it does with named causes and decisions, tradeoffs and risks, recommendation and options with costs, check coverage, an explicit read-depth line, consequences, artifact-first links, and the exact question and reply choices; a label-only template or a score without coverage fails.`

- `src/core/sdlc-traceability.test.ts`: update `Last updated: 2026-12-23` to `Last updated: 2026-12-25` at line 70. Add a `decisionOverviewParts` array with these exact strings: `**Situation:**`, `**What it does:**`, `**Tradeoffs and risks:**`, `**Recommendation and options:**`, `**Check:**`, `**Read depth:**`, `**Consequences:**`, `**Links:**`, `"At a glance is enough"`, `Open before deciding:`, `Keep it to one screen`, `pasted artifact bodies`, `End with the exact question and reply choices`, `The stop test before sending:`, `A filled template with the right labels but without those facts fails.`, `Planning round questions stay compact`. In clause `decision-overviews-unattended-and-depth`, update `docs` to assert `### Decision overviews`, all `decisionOverviewParts` strings, `Bad example (fails the stop test):`, `Good example (passes the stop test):`, `### Unattended runs`, and `### Conditional depth`. Update every skill entry in that clause to assert `## Human decision overview`, `one screen`, all `decisionOverviewParts` strings, and its existing extra section strings (`## Depth check` where previously present, `## Unattended runs`). Rename clause id `five-part-overview-at-every-escalation` to `substantive-decision-overview-at-every-gate`; update its docs entry to `["### Decision overviews", "The stop test before sending:"]`, keep its existing evalRubrics and add one `substantive-overview` entry for each of the nine primary scenarios listed above, and update its skill entries for all nine skills to assert `## Human decision overview`, `At every human stop`, `one screen`, and `The stop test before sending:`. Add three tests: one that each of the nine gate `evals/<skill>/scenarios.json` files contains `"id": "substantive-overview"` and the exact rubric description above; one negative test that (a) `docs/SDLC.md` does not contain any of the five old bullet lines `- **The choice:** what is being decided and why it is here now.`, `- **Recommendation:** what you recommend and the main reason.`, `- **Options:** the realistic alternatives and their main tradeoffs, including revise or stop when they apply.`, `- **Consequences:** what happens next if accepted, and what stays unchanged if there is no answer.`, `- **Links:** where to read the full artifact, diff, or evidence.`, (b) each of the nine gate skills does not contain `**The choice:**`, `**Recommendation:**`, or `**Options:**`, (c) `README.md` and `site/src/pages/workflow.ts` do not contain `choice, recommendation, options, consequences, and links`, and (d) each of the nine gate scenario files does not contain any of `five-part decision overview`, `five-part overview`, `plain-language decision overview`, `choice, recommendation, options, consequences, and links`, `choice, recommendation, options (approve, defer, revise, reject), consequences including what stays unchanged, and links`, `Presents a decision overview`, `escalates with a decision overview`, or `with a decision overview on the ticket`; and one that each of the nine gate skills contains the exact Done-when line `The human decision overview passed the stop test, including the read-depth line.`
- `src/core/right-size.test.ts`: update line 245 expectation to `Last updated: 2026-12-25`. Add a test `documents the substantive decision overview contract` asserting `docs/SDLC.md` contains `**Situation:**`, `**What it does:**`, `**Tradeoffs and risks:**`, `**Recommendation and options:**`, `**Check:**`, `**Read depth:**`, `**Consequences:**`, `**Links:**`, `At a glance is enough`, `Open before deciding:`, `The stop test before sending:`, `Bad example (fails the stop test):`, `Good example (passes the stop test):`, `Planning round questions stay compact`, `End with the exact question and reply choices`, `pasted artifact bodies`, and `Last updated: 2026-12-25`; asserting `docs/adr/0021-substantive-decision-overviews.md` contains `Status: accepted` and `Supersedes in part: [0019](0019-personal-sdlc-with-grilling-lenses-and-confidence.md)`; asserting `docs/adr/0019-personal-sdlc-with-grilling-lenses-and-confidence.md` contains `Status: accepted; decision-overview portion superseded by [0021](0021-substantive-decision-overviews.md)`; asserting `GLOSSARY.md` contains `## Decision overview` and `A self-contained, plain-language brief at a human gate or escalation that states the situation, what changes, the tradeoffs and risks, what the check covered, the recommendation and options, whether the reader must open the artifact, the consequences, and links.`; asserting `TODO.md` contains `Last updated: 2026-12-25`, `| 23 | Substantive decision overviews at human gates | accepted 2026-12-25 |`, and `See ADR 0021. |`. Add `readdirSync` to the `node:fs` import and add an `it.effect` test that lists every `evals/<dir>` where `existsSync(join("evals", dir, "scenarios.json"))` is true and decodes each file with `Schema.decodeUnknownEffect(Schema.fromJsonString(ScenarioFileSchema))(read(...))`, expecting `schemaVersion` to be 1.
- `src/core/readme.test.ts:116-127`: add `expect(readme).toContain("Decision overviews")` stays, and add exact assertions for the new README sentence beginning `Decision overviews at every gate or escalation are a self-contained, one-screen brief in plain language:` through `...exact question and reply choices.` and for `[ADR 0021](docs/adr/0021-substantive-decision-overviews.md)`.
- `src/core/docs-site.test.ts:544-579`: replace `"the choice, recommendation, options, consequences, and links"` in the workflow page text list with the exact new workflow overview sentence from `site/src/pages/workflow.ts:134`; add `"ADR 0021: Substantive decision overviews at human gates"`; add an href assertion for `${repositoryUrl}/blob/${siteConfig.repositoryBranch}/docs/adr/0021-substantive-decision-overviews.md` beside the existing ADR 0020 href assertion.

Historical dated records and old reports remain unchanged. Do not edit `docs/reports/manual-validation-sdlc-audit-and-behavioral-evals.md` or older plans/specs.

## Data and interface shapes

No data, API, schema, migration, or report contract changes. The only structured data touched is the eval scenario JSON shape, which stays `ScenarioFileSchema` version 1: the new rubric uses the existing `id` and `description` string fields. `ReportSchema` version 1 in `src/core/contracts/report.ts` is unchanged. Markdown contract text in `docs/SDLC.md` and the nine skills uses the exact labels listed above; the skill overview section is self-contained per installed skill.

## Test cases

1. **SDLC contract content.** `src/core/sdlc-traceability.test.ts` and `src/core/right-size.test.ts` assert `docs/SDLC.md` contains all eight part labels, the read-depth phrases, `The stop test before sending:`, `Bad example (fails the stop test):`, `Good example (passes the stop test):`, `Planning round questions stay compact`, `End with the exact question and reply choices`, `pasted artifact bodies`, and `Last updated: 2026-12-25`. This fails before the docs edit because the old section has only the five old labels and the old date.
2. **All nine gate skills carry the contract.** `src/core/sdlc-traceability.test.ts` asserts every one of the nine skill files contains `## Human decision overview`, every part label, both read-depth phrases, the stop-test heading and label-only failure line, `one screen`, `pasted artifact bodies`, `End with the exact question and reply choices`, and `At a glance is enough`/`Open before deciding:`. This fails before the skill edits because the skills have only the old five-part wording.
3. **Every gate skill has a substantive primary rubric.** A new `sdlc-traceability` clause `substantive-decision-overview-at-every-gate` maps the nine primary gate scenarios to the `substantive-overview` rubric, and a new test asserts each of the nine `evals/<skill>/scenarios.json` files contains `"id": "substantive-overview"` and the exact description above. This fails before the eval edits because the rubric id does not exist.
4. **Old overview wording is gone from current docs and skills.** A new negative test asserts the five old bullet lines are absent from `docs/SDLC.md`; `**The choice:**`, `**Recommendation:**`, and `**Options:**` are absent from each of the nine gate skills; `choice, recommendation, options, consequences, and links` is absent from `README.md` and `site/src/pages/workflow.ts`; and the listed old scenario phrases (`five-part decision overview`, `five-part overview`, `plain-language decision overview`, the old label-list phrases, `Presents a decision overview`, `escalates with a decision overview`, and `with a decision overview on the ticket`) are absent from each of the nine gate scenario files. This fails before the edits because the old strings exist in those files. The docs bad example intentionally keeps the words `**The choice:**` and `**Recommendation:**` inside a quoted failure example, so the per-skill label absence assertion does not run on `docs/SDLC.md`.
5. **README summary and ADR link.** `src/core/readme.test.ts` asserts the new decision-overview sentence and the ADR 0021 link exist in `README.md`, while the existing `Decision overviews` assertion still passes. This fails before the README edit because the old five-label sentence lacks the new text and the ADR 0021 link is absent.
6. **Workflow page rendered copy and ADR 0021 link.** `src/core/docs-site.test.ts` asserts `workflow.html` contains the exact new overview sentence, `ADR 0021: Substantive decision overviews at human gates`, and the ADR 0021 GitHub href. This fails before the workflow page edit because the old phrase is present and the ADR 0021 link is absent.
7. **ADR and glossary state.** The `right-size.test.ts` test `documents the substantive decision overview contract` asserts ADR 0021 has `Status: accepted` and `Supersedes in part: [0019](0019-personal-sdlc-with-grilling-lenses-and-confidence.md)`, ADR 0019's status line is `Status: accepted; decision-overview portion superseded by [0021](0021-substantive-decision-overviews.md)`, `GLOSSARY.md` contains the `Decision overview` term and definition, and `TODO.md` contains the decision-log row 23 text and `Last updated: 2026-12-25`. This fails before the TODO.md edit and passes once TODO.md row 23 and `Last updated: 2026-12-25` are added alongside the existing planning-time ADR and glossary content.
8. **Every eval scenario file decodes.** `src/core/right-size.test.ts` iterates every `evals/*/scenarios.json` and decodes each with `ScenarioFileSchema` version 1; the test passes only when all scenario JSON files remain valid after rubric edits. It fails if a JSON edit breaks structure or required fields.
9. **Skill Done-when coverage.** `src/core/sdlc-traceability.test.ts` asserts each of the nine skills contains the exact Done-when line `The human decision overview passed the stop test, including the read-depth line.` This fails before the skill edits because eight skills lack the line and discover has the old wording.

## Verification commands

- `pnpm test`: all Vitest files pass, including the updated traceability, right-size, readme, and docs-site tests, and the eslint rule test passes.
- `pnpm dev validate`: prints `Validated 15 skill(s), 0 draft(s), 4 deprecated.`
- `pnpm run typecheck:site`: exits 0.
- `pnpm docs:build`: exits 0 and builds the workflow page with the new copy and ADR 0021 link.
- `pnpm dev catalog --check`: exits 0 because shipped skill frontmatter descriptions do not change.
- `pnpm check`: lint, typecheck, site typecheck, docs build, tests, build, validate, catalog freshness, and generated freshness all pass.
- Manual Slice 4 verification (plan lines 206-215; not an automated command):
  - Create a temporary fixture repository outside this worktree and outside ticket #63's repository context, for example under the session temp directory. Give it a neutral ticket, a small representative plan and checker result that do not mention the decision-overview contract, and no copy of ticket #63 or the approved plan.
  - Expose only the updated worktree skills to fresh sessions through project-local links or a temporary harness skill symlink that resolves into this worktree, and verify the loaded skill path before running. Do not use the global skill links, which point at the main checkout's old skills.
  - Run the plan approval prompt "Finish the plan for this ticket and bring it back for plan approval. Do not write code or a spec." and the escalation prompt "The plan checker returned low confidence because a required security audit is missing. Stop and ask me how to proceed." with read-only output: the fresh session returns only the decision overview text and does not edit the fixture, ticket #63, the approved plan, code, or docs.
  - Expected pass: both outputs include all eight parts, named causes and decisions, an explicit read-depth line, a check coverage statement, the closing rules, and the exact question and reply choices. Expected fail: a metadata-only overview sample fails the stop test. A run that uses global links, includes ticket #63 or contract wording in the fixture, lets the session edit files, or tests the wrong skill is invalid and must be discarded and rerun.
  - Record the fixture description, skill-link target, prompts, outputs or session links, and pass or fail verdicts in ticket #63 Manual QA. Leave checkbox confirmation to the human.

## Docs and generated updates

- `docs/SDLC.md`, `README.md`, `site/src/pages/workflow.ts`, `TODO.md`.
- Nine `skills/sdlc/*/SKILL.md` files: `discover`, `write-plan`, `write-spec`, `implement-ticket`, `review-change`, `verify-change`, `release-change`, `production-follow-up`, `challenge-artifact`.
- `evals/discover/scenarios.json`, `evals/write-plan/scenarios.json`, `evals/write-spec/scenarios.json`, `evals/implement-ticket/scenarios.json`, `evals/review-change/scenarios.json`, `evals/verify-change/scenarios.json`, `evals/release-change/scenarios.json`, `evals/production-follow-up/scenarios.json`, `evals/challenge-artifact/scenarios.json`.
- `src/core/sdlc-traceability.test.ts`, `src/core/right-size.test.ts`, `src/core/readme.test.ts`, `src/core/docs-site.test.ts`.
- Ticket #63 Manual QA evidence for the two Slice 4 isolated-fixture dry runs and the metadata-only failure check; checkbox confirmation stays with the human.
- No generated catalogs, bundles, scripts, migrations, or report schema files change. `docs/adr/0021-substantive-decision-overviews.md`, `docs/adr/0019-personal-sdlc-with-grilling-lenses-and-confidence.md`, and `GLOSSARY.md` were already updated during planning and need no further edits.

## Rollback and stop points

Revert the slice changes in `docs/SDLC.md`, the nine skills, README, workflow page, TODO, tests, and evals together; the plan and ADR remain an approved record unless the plan itself is withdrawn. Stop and route back to `write-plan` if the contract wording cannot satisfy the traceability tests without dropping a required part or the closing rules, if an eval rubric change requires a scope or behavior change, if ADR 0021 collides with another ADR number after merge and renumbering cannot update links cleanly, or if `pnpm check` fails for a reason outside the listed files.

## Open gaps

None.
