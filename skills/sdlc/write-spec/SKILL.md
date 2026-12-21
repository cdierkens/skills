---
name: write-spec
description: Turn an approved plan into a mechanical code-change spec with concrete touchpoints, interfaces, data shapes, test cases, and verification commands. Stops on behavior or scope gaps instead of deciding them. Use after plan approval and before implementation. Not for planning, coding, or reviewing a diff.
---

# Write the code-change spec

Turn an approved plan in `docs/plans/YYYY-MM-DD-<slug>.md` into a code-change spec in `docs/specs/YYYY-MM-DD-<slug>.md`. Own the mechanical translation from behavior and systems decisions into exact code changes, tests, and verification steps. Make no product, scope, or behavior decisions. Leave planning to `write-plan`, code to `implement-ticket`, and review to `review-change`.

## Before writing

1. Read the ticket, `AGENTS.md`, the plan, `GLOSSARY.md`, relevant ADRs, and the repo files the plan touches. Parse the plan frontmatter and require `status: active`. If it is `draft`, `abandoned`, `shipped`, or `superseded`, stop: attended runs explain that plan approval is required; unattended runs return a blocked report. If blocking open questions remain, stop and name them.
2. Check for an existing spec on this plan or ticket. Update a `draft` spec only with consent. Never rewrite an active, shipped, superseded, or abandoned dated record.
3. Read the actual code, tests, scripts, data, schemas, callers, and repo commands. Cite concrete paths and records. If the plan contradicts current code, or you find a missing behavior, ambiguous requirement, or scope gap, stop and route the gap back to `write-plan` and the human. Do not decide it in the spec.
4. Capture the current test baseline and the exact repository verification commands from `AGENTS.md`, package scripts, and the plan.

## Write the spec

Save to `docs/specs/YYYY-MM-DD-<slug>.md`, creating the directory if needed.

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

Keep implementation detail concrete enough that `implement-ticket` makes no design choices. Do not specify unrelated cleanup. Set `status: draft`.

## Check and approve

Run a fresh `challenge-artifact` run with the `spec` checklist against the spec. The checker returns a verdict and confidence with evidence tested, risks, missing audits, and what would raise confidence.

- On `revise`, fix mechanical findings and recheck. The fix-and-check cap is 3 rounds; on the third failed round, escalate to the human.
- On `blocked`, missing gate prerequisites, or confidence below the repo threshold (default 80) or missing audits, stop and escalate to the human with a decision overview.
- On `pass` with adequate confidence, stop for spec approval. Present a human decision overview:
  - **The choice:** approve the code-change spec for implementation.
  - **Recommendation:** approve, or name the specific revision, and why.
  - **Options:** approve, revise named parts, reject, or route back to planning.
  - **Consequences:** approval sets the spec `active` and starts `implement-ticket`; nothing else changes until you answer.
  - **Links:** the spec, test cases and verification commands, checker report, and open gaps.

Only after explicit human approval, record the approval and set the spec `status: active` in a follow-up update. Use `superseded` or `abandoned` when replaced or dropped; a later release stage sets `shipped`.

## Report

Write `docs/reports/write-spec-YYYY-MM-DD-<slug>.report.json` as a `ReportSchema` version 1 JSON object with `skill: "write-spec"`, `subject` as the spec path, `outcome`, `recommendation`, `checks` covering `plan-prerequisites`, `repo-grounding`, `code-touchpoints`, `test-cases`, `verification-commands`, and `no-design-decisions`, `findings`, `assumptions`, `openQuestions`, `uncertainty` with uncalibrated state unless documented calibration exists, `humanReview`, and `metrics` including `spec.test_cases`, `spec.touchpoints`, `spec.confidence`, and `spec.gaps`. Set `humanReview.required` true for spec approval, routed gaps, low confidence, missing audits, blocked checks, or high or critical findings.

## Unattended runs

Never ask questions. Use the approved plan and repo evidence to write the spec draft, or write a blocked report naming the missing plan approval or plan gaps. Never make behavior or scope decisions, mark the spec active, edit code, or run implementation. If the spec draft is written, hand off to a fresh `challenge-artifact` run with the `spec` checklist and stop for human approval.

## Follow-up candidates

When writing the spec spots unrelated cleanup or an out-of-scope follow-up worth remembering, include a `## Follow-up candidates` section in the human-facing handoff with one line per candidate:

- Title: <single-line title> | Source: <single-line source>

Do not write `IDEAS.md` during a gated run. Do not add fields to `ReportSchema` version 1. The candidate is ready for a separate `ideas add --title "<title>" --source "<source>"` capture after the run, never during it.

## Handoff

Report the spec path, report path, test count, verification commands, confidence, open gaps, and checker report. On spec approval, hand off to `implement-ticket` with the ticket, plan, and spec. Do not edit code, create commits, or change tracker state except recording the spec approval when asked.

## Done when

- The plan was `status: active` and no plan gap was silently decided.
- The spec contains concrete touchpoints, data shapes, exact test cases, verification commands, docs updates, and rollback or stop points.
- A fresh `challenge-artifact` spec check ran and confidence was reported.
- The spec is only `active` after explicit human approval.
- The report exists and follows the report contract.
- No code, tests, branches, tickets, or unrelated docs changed.
