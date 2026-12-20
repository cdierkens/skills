---
name: write-plan
description: Turn an approved spec into a vertical-slice implementation plan with verification commands, docs updates, and rollback points. Use after write-spec and before split-tickets. Not for changing the spec, writing tickets, implementing code, or reviewing a diff.
---

# Write an implementation plan

Turn an active spec into an executable plan in `docs/plans/YYYY-MM-DD-<slug>.md`. Own the approach, tracer-bullet slices, verification, and risks. Leave the spec, tickets, and code to other stages, and hand off to `split-tickets` without a separate plan approval gate.

## Route check

Skip on the Quick route when the issue or request done criteria and a straightforward change do not need vertical slices. Use on the Full route after an active spec or when scope, ordering, or risk needs an explicit plan.

## Before writing

1. Read `AGENTS.md`, repo docs, and the spec from the user's path or the latest active spec in `docs/specs/`. Parse frontmatter and require `status: active`. If it is `draft`, `abandoned`, `shipped`, or `superseded`, stop: attended runs explain that H2 approval or a new spec is required; unattended runs return a blocked report. If blocking open questions remain, stop and name them.
2. Read the linked brief from `docs/briefs/` when present or named, plus the linked discovery and repo context. When a brief is present, parse its frontmatter and require `status: active`; if it is `draft`, `shipped`, `superseded`, or `abandoned`, stop and point to `document` or `challenge-artifact`. If no brief is present, proceed from the spec and repo and note that gap; do not invent a brief.
3. Check for an existing plan on the same spec or focus. Read its frontmatter. Update a `draft` plan only with consent; never rewrite an active, shipped, superseded, or abandoned plan. Create a new dated file and note the older path when it supersedes one.
4. Research the actual files, callers, tests, scripts, data, and patterns the spec touches. Cite repo facts so each slice is feasible. If a spec assumption contradicts current code, record the discrepancy and stop when it blocks the plan instead of building on a guess.
5. If a material user decision blocks the approach and the spec or repo does not settle it, attended runs ask one question with a recommended answer; unattended runs choose the conservative reversible default only when it does not change scope, record it as an assumption and open question, and stop with a blocked report if it would change scope.

## Write the plan

Save to `docs/plans/YYYY-MM-DD-<slug>.md`, creating the directory if needed. Use tracer-bullet vertical slices, not horizontal layer phases. Each slice delivers one observable outcome end to end and is independently verifiable. Make the first slice the smallest useful end-to-end proof.

```markdown
---
title: <Title>
status: draft
date: YYYY-MM-DD
---

# <Title>

## Source

- Spec: `docs/specs/YYYY-MM-DD-<slug>.md`
- Brief: `docs/briefs/YYYY-MM-DD-<slug>.md` or `None`

## Approach and decisions

Chosen approach, why it fits current code and the spec, and material user decisions with their reasons.

## Rejected alternatives

Approaches considered and why they were rejected.

## Repo facts

Current behavior, callers, patterns, tests, docs, and constraints found by reading the repo, with citations.

## Slices

### Slice 1: <Outcome-oriented title>

- **Value:** observable outcome delivered end to end.
- **Scope:** what this slice includes and excludes.
- **Touches:** likely files, callers, or areas; revalidate paths before editing.
- **Acceptance criteria:** testable conditions traced to spec requirements.
- **Verification:** exact commands or checks and expected outcomes, including edge and failure cases.
- **Docs updates:** current-state docs, migrations, generated files, or contracts to update, or `None`.
- **Depends on:** earlier slice titles or `None`.
- **Rollback or stop:** how to back out safely or when to stop for a human.

## Risks and stop points

Risks, unknowns, and conditions that require a human decision or stop.

## Out of scope

What the plan does not change.
```

Keep to the smallest useful set of slices, usually 1 to 8. If the work needs more, recommend splitting or trimming the spec. Do not smuggle work beyond the spec. Set `status: draft`. Leave it `draft` while challenge findings or blocking open questions remain; non-blocking assumptions or open questions recorded in the plan do not block activation once the challenge passes. After a fresh `challenge-artifact` run on the `plan` checklist returns `pass`, record the challenge report path and set `status: active` in a follow-up `write-plan` update; `split-tickets` requires an active plan with a passing challenge. Use `superseded` or `abandoned` when replaced or dropped; a later integration stage sets `shipped` when the work lands, and `write-plan` never sets `shipped`.

## Report

Write `docs/reports/write-plan-YYYY-MM-DD-<slug>.report.json` as a `ReportSchema` version 1 JSON object. For a blocked run with no plan file, derive `<slug>` from the request and still write the report. Use these fields:

- `schemaVersion`: `1`
- `skill`: `"write-plan"`
- `skillVersion`: skill git SHA or content hash
- `subject`: plan path
- `outcome`: `"pass" | "fail" | "partial" | "blocked"`
- `recommendation`: `"proceed" | "revise" | "escalate"`
- `checks`: array of `{ "id": string, "status": "pass" | "fail" | "not_run", "evidence"?: string }`, covering `spec-prerequisites`, `repo-research`, `plan-structure`, and `plan-artifact`
- `findings`: array of `{ "id": string, "severity": "low" | "medium" | "high" | "critical", "summary": string, "evidence": string, "location"?: string }`
- `assumptions`: array of `{ "text": string, "impact": "low" | "medium" | "high", "validation"?: string }`
- `openQuestions`: string array
- `uncertainty`: `{ "level": "low" | "medium" | "high", "basis": string, "calibration": "uncalibrated" | "calibrated", "probability"?: number }` where `probability` is `0` to `1`
- `humanReview`: `{ "required": boolean, "reasons": string[] }`
- `metrics`: object mapping namespaced strings to numbers, including `plan.slices` set to the slice count

Set `uncertainty.calibration` to `"uncalibrated"` unless documented calibration records exist for this exact skill version, model, and harness; if calibrated, cite those records in `uncertainty.basis`. `probability` is allowed only when calibrated. When a blocking open question exists, include it in `openQuestions` and set `humanReview.required` to true with reason `"blocking-open-question"`.

Use `outcome: "pass"` when the plan is complete with vertical slices, verification, docs updates, rollback, and cited repo facts and is ready for challenge, `"partial"` when assumptions or open questions limit the plan, and `"blocked"` when the spec is missing or not active, a required brief is not active, blocking questions remain, or no feasible approach can be written. Set `recommendation` to `proceed` when ready for a fresh `challenge-artifact` run, `revise` when a gap can be closed, and `escalate` when blocked. Set `humanReview.required` to true for a blocked result or missing active spec or required brief (reason `"active spec or brief required"`), blocking open questions, missing required evidence, a `not_run` check the plan depends on, high uncertainty, high or critical findings, or unresolved material decisions, with the reasons listed. H3 approval is reported by `split-tickets` after ticket drafts exist; `write-plan` does not set it unless a blocker needs a human now.

## Unattended runs

Never ask questions. Gather repo facts, write the plan with `status: draft`, and record assumptions and open questions. If the spec is missing or not active, a required brief is not active, blocking questions remain, or no feasible approach can be written, write a blocked report naming the prerequisite or decision. Do not mark the plan `active`, write the spec, create tickets, edit code, or assume plan approval. When a plan was written, hand off to a fresh `challenge-artifact` run with the `plan` checklist; on a prerequisite-blocked run with no plan, stop with the single blocked report and no challenge handoff.

## Handoff

Report the plan path, report path, slice count, assumptions, open questions, and the challenge report path when one exists. Hand off to a fresh `challenge-artifact` run with the `plan` checklist. After it returns `pass`, record the challenge report path, set the plan `active`, and hand off to `split-tickets`. Do not stop for a separate plan approval: plan and ticket drafts go to H3 together. Do not edit the spec, code, or tracker state.

## Done when

- The spec was `status: active`, and no blocking open questions were ignored.
- Repo facts back the approach and slices, with material user decisions and rejected alternatives recorded.
- Slices are vertical, independently verifiable, ordered, and include verification, docs updates, dependencies, and rollback or stop points.
- The plan exists at the right path and is not marked `active` before a passing challenge.
- The handoff report exists and follows the report contract.
- No spec, code, ticket, tracker, branch, commit, or configuration state changed.
