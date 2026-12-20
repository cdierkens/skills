---
name: write-spec
description: Turn a rough idea or request into a decision-complete spec in docs/specs/. Use before planning or coding a non-trivial change when requirements, scope, or tradeoffs are unresolved. Not for creating tickets, implementation, or code review.
---

# Write a spec

Turn an idea into a written spec another agent or engineer can execute without this conversation. Own the problem, requirements, and tradeoffs. Leave planning, tickets, and code to later stages.

## Route check

Skip on the Quick route when the issue or request done criteria are clear. Use when scope, requirements, or tradeoffs are unresolved, risk is higher, or a Full-route trigger in `docs/SDLC.md` applies.

## Before writing

1. Read `AGENTS.md`, related docs, existing files in `docs/specs/`, and any linked or named brief in `docs/briefs/`. When a brief is provided, parse its frontmatter and require `status: active`; if it is `draft`, `shipped`, `superseded`, or `abandoned`, stop and point to `document` or `challenge-artifact`. Use the brief's cited facts and constraints as starting context, verify them against the repo, and explore the codebase for facts instead of asking questions the repo can answer.
2. Check whether a spec already covers this work. Read its frontmatter before editing. Update a `draft` or `active` spec with the user's consent instead of creating a near duplicate. Never rewrite a `shipped` or `superseded` spec body; create a new spec and note the older path in Decisions.
3. Ask only questions whose answers change requirements, scope, or acceptance criteria, one at a time, each with your recommended answer. Make routine process and reversible design choices yourself and record them as Decisions instead of asking. Explore the branches only where they remain open: problem, users, measurable success, scope boundaries, constraints, failure states, rollout or migration, and non-goals.
4. Ask for concrete evidence when an answer is vague ("slow", "confusing", "unreliable"). Do not accept vague answers as requirements.
5. If the user says "just decide" or "skip the questions", state the assumptions you would make, record them as decisions or open questions, and still produce the spec.

## Write the spec

Save to `docs/specs/YYYY-MM-DD-<slug>.md`, creating the directory if needed. Keep implementation detail high level unless the design itself is the requirement.

```markdown
---
title: <Title>
status: draft
date: YYYY-MM-DD
---

# <Title>

## Problem

What is wrong, for whom, and why it matters.

## Goals and success signals

Measurable outcomes and how we will know the change worked.

## Users and use cases

Primary and secondary users, their context, and the workaround they use today.

## Requirements

1. Numbered, testable requirements.
2. Keep each requirement singular.

## Acceptance criteria

- [ ] A testable condition that proves the requirement is met.

## Non-goals

What is explicitly out of scope.

## Decisions

Chosen options, tradeoffs, and the reason for each.

## Open questions

Questions that still block confidence, or `None`.

## Risks and rollback

Failure modes, dependencies, and how to back out.
```

Set `status: draft` while requirements are still being discussed. Change it to `active` only after the user approves the requirements. Set `status: abandoned` if dropped. Use `status: superseded` when another spec replaces it. A later integration stage sets `shipped` when the implementation lands; `write-spec` never sets `shipped`.

## Report

Write `docs/reports/write-spec-YYYY-MM-DD-<slug>.report.json` as a `ReportSchema` version 1 JSON object with these fields:

- `schemaVersion`: `1`
- `skill`: `"write-spec"`
- `skillVersion`: skill git SHA or content hash
- `subject`: spec path
- `outcome`: `"pass" | "fail" | "partial" | "blocked"`
- `recommendation`: `"proceed" | "revise" | "escalate"`
- `checks`: array of `{ "id": string, "status": "pass" | "fail" | "not_run", "evidence"?: string }`
- `findings`: array of `{ "id": string, "severity": "low" | "medium" | "high" | "critical", "summary": string, "evidence": string, "location"?: string }`
- `assumptions`: array of `{ "text": string, "impact": "low" | "medium" | "high", "validation"?: string }`
- `openQuestions`: string array
- `uncertainty`: `{ "level": "low" | "medium" | "high", "basis": string, "calibration": "uncalibrated" | "calibrated", "probability"?: number }` where `probability` is `0` to `1`
- `humanReview`: `{ "required": boolean, "reasons": string[] }`
- `metrics`: object mapping namespaced strings to numbers

Set `uncertainty.calibration` to `"uncalibrated"` unless documented calibration records exist for this exact skill version, model, and harness; if calibrated, cite those records in `uncertainty.basis`. `probability` is allowed only when calibrated. When a blocking open question exists, include it in `openQuestions` and set `humanReview.required` to true with reason `"blocking-open-question"`.

Use `outcome: "pass"` when the spec is complete and ready for H2, `"partial"` when open questions remain, and `"blocked"` when the spec cannot be written. Set `recommendation` to `proceed`, `revise`, or `escalate` to match. Set `humanReview.required` to true for H2 approval, blocking open questions, high uncertainty, failed required checks, high or critical findings, or missing evidence, with the reasons listed.

## Gate briefs

When asking for H2 approval, present a decision brief before the question:

- **Decision:** H2 approval of the spec and exact choice requested.
- **Recommendation:** approve, revise, or reject, with why.
- **If approved:** set the spec active and hand off to write-plan.
- **Not included:** no plan, tickets, implementation, or tracker writes.
- **Evidence:** links to the spec, report, challenge report, open questions, and key success signals.
- **Risks and unknowns:** scope, assumptions, uncertainty, cost, and reversibility.
- **Alternatives:** revise specific requirements, reject, or abandon the spec.
- **Default:** no answer leaves the spec draft and no plan starts.
- **Answer:** `approve H2`, `revise <changes>`, `reject`, or `abandon`.

Keep it to one screen and link full artifacts. Never ask only "approve?" without this context.

## Unattended runs

If no human can answer questions, gather what the repo can answer and stop with the draft, explicit assumptions, open questions, and a blocked H2 handoff. Do not invent product requirements or mark the spec `active`. Write the report with `outcome: "blocked"` or `"partial"` and `recommendation: "escalate"`, and hand off to a fresh `challenge-artifact` run with the `spec` checklist.

## Handoff

Report the spec path, report path, a short summary, any unresolved decisions, and that a fresh `challenge-artifact` run on the `spec` checklist comes before H2, then `write-plan` is next once the spec is `active`. Do not edit source code or create tracker issues.

## Done when

- The spec exists at the right path with required frontmatter and sections.
- Every requirement is singular and testable, with acceptance criteria.
- Decisions, assumptions, and open questions are explicit.
- `status` matches reality, and existing shipped or superseded specs were not rewritten.
- The handoff report exists and follows the report contract.
- No source files or tracker state changed.
