---
name: write-spec
description: Turn an approved plan into a mechanical code-change spec with concrete touchpoints, interfaces, data shapes, test cases, and verification commands. Stops on behavior or scope gaps instead of deciding them. Use after plan approval and before implementation. Not for planning, coding, or reviewing a diff.
---

# Write the code-change spec

Turn an approved plan in `docs/plans/YYYY-MM-DD-<slug>.md` into a code-change spec in `docs/specs/YYYY-MM-DD-<slug>.md`. Own the mechanical translation from behavior and systems decisions into exact code changes, tests, and verification steps. Make no product, scope, or behavior decisions. Leave planning to `write-plan`, code to `implement-ticket`, and review to `review-change`.

## Context budget

- Start this stage in a fresh session from the compact handoff, not the prior transcript. If this session already contains a prior stage or round, stop with a fresh handoff instead of continuing. Do not continue into another stage or review cycle in this session.
- Read only the ticket, artifact and report paths, and cited files or line ranges this stage needs. Do not crawl the repo, walk full directories, or load generated, vendor, or dependency trees.
- Fresh-context subagents receive a compact context packet under about 25k tokens: exact paths with sections or line ranges, changed files and diff hunks, and prior findings. No chat history, producer defense, or pasted report bodies. Subagents never spawn subagents.
- End every handoff with a `Next session` block (ticket, next skill, artifact and report paths, one-line state, first action) and stop so the next stage starts fresh.

## Human decision overview

For spec approval, **What it does** is the exact code touchpoints, tests, and verification commands, and **Check** is the spec challenge coverage.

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

## Depth check

Keep the spec flow on every ticket. For a small clear ticket with a compact plan, keep the spec short while still including frontmatter, Source, Change summary, Code touchpoints, Data and interface shapes, Test cases with exact assertions, Verification commands, Docs and generated updates, Rollback and stop points, and Open gaps, and still run the full `spec` checklist. Never skip the check or spec approval.

## Ticket and stage record

Stage labels mirror the stage record; the stage record is authoritative state. At stage spec the record mirrors `stage:spec`. Use `pnpm dev sdlc status --ticket <n> --json` to read state and worktree fields instead of a `## Worktree` section. From stage plan run forward `pnpm dev sdlc record --ticket <n> --stage spec` requiring the plan gate pass or waiver. From stage implement, review, or validate for a spec gap or finding route run `pnpm dev sdlc record --ticket <n> --stage spec --reason "<finding or gap route>"`; from stage release or follow-up stop blocked because those backward edges are rejected. Keep the readable gate record on the ticket: append the spec link, each checker verdict and confidence, the decision overview, approval record, and report link as they happen. Use `pnpm dev sdlc record --ticket <n> --blocked "<reason>"` when escalating and `pnpm dev sdlc record --ticket <n> --clear-blocked` once resolved. Never write unrelated tracker state, code, or plans. Never read or write a `## Worktree` section.

## Before writing

Read worktree and state through `pnpm dev sdlc status --ticket <n> --json` and require the current checkout to be inside the recorded worktree with the recorded branch checked out before writing or checking. On a missing, malformed, stale, or wrong record, stop blocked with remediation to create or enter the recorded ticket worktree or fix the stage record. Write the spec and report inside the ticket worktree; never edit code in this stage.

1. Read the ticket, `AGENTS.md`, the plan, `GLOSSARY.md`, relevant ADRs, and the repo files the plan touches. Read the linked plan challenge report (`docs/reports/challenge-artifact-plan-<plan-key>-round-<n>.report.json`) and require the latest round to be `pass` with recommendation `proceed`, confidence at or above the repo threshold (default 80), and no missing audits; stop blocked if missing, failing, low confidence, or missing audits. Parse the plan frontmatter and require `status: active`. If it is `draft`, `abandoned`, `shipped`, or `superseded`, stop: attended runs explain that plan approval is required; unattended runs return a blocked report. If blocking open questions remain, stop and name them.
2. Check for an existing spec on this plan or ticket. Update a `draft` spec only with consent. Never rewrite an active, shipped, superseded, or abandoned dated record.
3. Read the actual code, tests, scripts, data, schemas, callers, and repo commands. Cite concrete paths and records. If the plan contradicts current code, or you find a missing behavior, ambiguous requirement, or scope gap, stop and route the gap back to `write-plan` and the human. Do not decide it in the spec.
4. Capture the current test baseline and the exact repository verification commands from `AGENTS.md`, package scripts, and the plan.

## Write the spec

Save an initial spec to `docs/specs/YYYY-MM-DD-<slug>.md`, creating the directory if needed. A review-fix revision created for accepted review findings goes to a new file `docs/specs/YYYY-MM-DD-<slug>-review-<round>.md` with `Supersedes: <original spec path>` in frontmatter; never rewrite the original active spec body. The new revision becomes the current active spec and the original's status metadata may be changed to `superseded` only after the revision exists.

```markdown
---
title: <Title>
status: draft
date: YYYY-MM-DD
---

# <Title>

## Source

- Ticket:
- Plan: `docs/plans/YYYY-MM-DD-<slug>.md`
- Glossary and ADRs:

## Change summary

The mechanical change derived from the plan, with no new design decisions.

## Code touchpoints

Files, functions, types, schemas, interfaces, callers, migrations, and generated files to change, with current behavior citations.

## Data and interface shapes

Inputs, outputs, types, validation, storage changes, and backward compatibility.

## Test cases

Numbered exact tests and assertions, including failure paths and edge cases traced to plan acceptance criteria. Each test states what it proves and how it fails before the implementation.

## Verification commands

Exact commands and expected outcomes, including repository checks.

## Docs and generated updates

Current-state docs, generated files, migrations, and release notes to update, or `None`.

## Rollback and stop points

How to back out and conditions that require returning to planning.

## Open gaps

`None` or exact plan gaps routed back to `write-plan` before implementation.
```

Keep implementation detail concrete enough that `implement-ticket` makes no design choices. Do not specify unrelated cleanup. Set `status: draft` for an initial spec.

## Review-fix revisions

When `review-change` routes accepted findings back to this skill, work in review-fix mode from a fresh session with a compact context packet: the review report path, accepted finding ids, original spec, approved plan, and only the affected code and test slices. Do not carry the implementation or review transcript. If any finding changes behavior or scope, do not edit the spec; route it to `write-plan` and the human.
2. Create a new dated revision file `docs/specs/YYYY-MM-DD-<slug>-review-<round>.md` with frontmatter `Supersedes` pointing at the original spec, updated test cases, code touchpoints, and verification commands, and `status: active` only after it passes the spec challenge.
3. Never rewrite the original active spec body. After the revision passes its check, update only the original spec's frontmatter status to `superseded`, link the revision from the ticket, and hand it to `implement-ticket`. No new human approval is required when the findings stay within the approved plan behavior and scope; escalate on behavior, scope, or low confidence.

## Check and approve

Run a fresh `challenge-artifact` run with the `spec` checklist against the spec. The checker returns a verdict and confidence with evidence tested, risks, missing audits, and what would raise confidence.

- On `revise`, stop with a compact fix handoff naming the finding ids, affected files, and target checks. Apply the fix and recheck in fresh sessions from that handoff; do not loop inside the producing session. The fix-and-check cap is 3 rounds; on the third failed round, escalate to the human.
- On `blocked`, missing gate prerequisites, or confidence below the repo threshold (default 80) or missing audits, stop and escalate to the human with a decision overview.
- On `pass` with adequate confidence, stop for spec approval. Present a human decision overview using the Human decision overview section.

Only after explicit human approval for an initial spec (or after a passing review-fix revision check), set the spec `status: active`, write `docs/reports/write-spec-<spec-stem>.report.json`, and commit the spec, spec report, and checker reports locally on the ticket branch while keeping code edits, pushes, branches, and merges banned. Use `superseded` or `abandoned` when replaced or dropped; a later release stage sets `shipped`. Then record one gate update:

```bash
pnpm dev sdlc record --ticket <n> --stage spec --spec docs/specs/... --spec-report docs/reports/write-spec-<spec-stem>.report.json --spec-check docs/reports/challenge-artifact-spec-<spec-stem>-round-<n>.report.json
```

Add `--approve-spec --approved-by <human>` only for the initial spec approval. Keep readable ticket gate record updates. Local commits containing only the spec, spec report, and checker reports are allowed and required on the ticket branch; never commit code.

## Report

Write `docs/reports/write-spec-YYYY-MM-DD-<slug>.report.json` as a `ReportSchema` version 1 JSON object.

- `schemaVersion`: `1`
- `skill`: `"write-spec"`
- `skillVersion`: skill git SHA or content hash
- `subject`: the spec path
- `outcome`: `pass`, `fail`, `partial`, or `blocked`
- `recommendation`: `proceed`, `revise`, or `escalate`
- `checks`: `plan-prerequisites`, `plan-checker`, `repo-grounding`, `code-touchpoints`, `test-cases`, `verification-commands`, and `no-design-decisions`, each with `status` and `evidence`
- `findings`: each with `id`, `severity`, `summary`, `evidence`, and optional `location`
- `assumptions`: `{ text, impact, validation? }`
- `openQuestions`: string array
- `uncertainty`: `{ level, basis, calibration, probability? }` with `calibration` set to `"uncalibrated"` unless documented calibration exists for this exact skill version, model, and harness, basis naming every missing audit, and `probability` allowed only when `calibrated`
- `humanReview`: `{ required, reasons }`; set `humanReview.required` true for spec approval, routed gaps, low confidence, missing audits, blocked checks, or high or critical findings
- `metrics`: `spec.test_cases`, `spec.touchpoints`, `spec.confidence`, `spec.audits_missing`, and `spec.gaps`


## Unattended runs

Never ask questions. Use the approved plan and repo evidence to write the spec draft, or write a blocked report naming the missing plan approval or plan gaps. Never make behavior or scope decisions, mark the spec active, edit code, or run implementation. If the spec draft is written, hand off to a fresh `challenge-artifact` run with the `spec` checklist and stop for human approval.

## Follow-up candidates

When writing the spec spots unrelated cleanup or an out-of-scope follow-up worth remembering, include a `## Follow-up candidates` section in the human-facing handoff with one line per candidate:

- Title: <single-line title> | Source: <single-line source>

Do not write `IDEAS.md` during a gated run. Do not add fields to `ReportSchema` version 1. The candidate is ready for a separate `ideas add --title "<title>" --source "<source>"` capture after the run, never during it.

## Handoff

Report the spec path, report path, test count, verification commands, confidence, open gaps, checker report, and whether this was a review-fix revision. Record the report link on the ticket with `pnpm dev sdlc record`. On spec approval or passing review-fix revision, hand off to `implement-ticket` with the ticket, plan, and current spec revision. Do not edit code, push, create branches or PRs, merge, or change unrelated tracker state; local commits containing only the spec, spec report, and checker reports are allowed and required.

## Done when

- The human decision overview passed the stop test, including the read-depth line.
- The ticket and stage record were updated through `pnpm dev sdlc record` with stage, spec link, checker verdict and confidence, decision overview, approval record, and report link, or the run stopped blocked.
- The plan was `status: active` and no plan gap was silently decided.
- The spec contains concrete touchpoints, data shapes, exact test cases, verification commands, docs updates, and rollback or stop points.
- A fresh `challenge-artifact` spec check ran and confidence was reported.
- The spec is only `active` after explicit human approval.
- The report exists and follows the report contract.
- No code, tests, branches, PRs, merges, or unrelated tickets changed; local commits contain only the spec, spec report, and checker reports.
