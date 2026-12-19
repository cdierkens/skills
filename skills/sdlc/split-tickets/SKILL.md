---
name: split-tickets
description: Break an approved spec into small vertical GitHub Issues with acceptance criteria and dependency order. Use after write-spec or when a spec needs actionable tickets. Not for writing the spec, implementing tickets, or creating duplicate local backlog files.
---

# Split a spec into tickets

Turn one approved spec into the smallest useful set of vertical slices and create GitHub Issues only after showing the complete drafts and getting explicit approval.

## Prerequisites

Read `docs/agents/issue-tracker.md`. Attended: if it is missing, stop and ask the user to run `setup-repo` first. Unattended: do not ask questions; return a blocked handoff naming the missing tracker config and the `setup-repo` remediation. Only the GitHub Issues adapter exists today. Never write tracker config, create labels, or use another tracker on your own.

Read the spec from the user's path or the latest active spec in `docs/specs/`. Parse its frontmatter and require `status: active`. If it is `draft`, `abandoned`, `shipped`, or `superseded`, stop: attended runs explain that H2 approval or a new spec is required, and unattended runs report a blocked handoff. If blocking open questions remain, stop and name them before splitting.

## Slice the work

- Each ticket delivers one observable outcome end to end. Avoid horizontal layer tickets such as "database changes", "API changes", or "UI changes".
- Produce 1 to 8 tickets. If the work needs more, recommend splitting the spec or deferring later slices.
- Keep the first slice the smallest useful end-to-end proof.
- Each ticket draft has:
  - **Title:** short, action-oriented.
  - **Spec:** `docs/specs/YYYY-MM-DD-<slug>.md`.
  - **What to build:** the outcome for users or the system.
  - **Acceptance criteria:** testable checklist items traced to the spec.
  - **Blocked by:** earlier slice titles or `None`.
  - **Out of scope:** only when a boundary would otherwise be easy to miss.
- Order tickets by dependency. Make the critical path and parallel work obvious.
- Do not include implementation file paths, code, or prescriptive internals.

## Confirm and create

Hand the full drafts and dependency order to a fresh `challenge-artifact` run with the `tickets` checklist and the stable artifact key derived from the source spec filename stem. Fix supported findings and request a fresh challenge in a new context; a blocked check or the round cap stops for H-Escalate. After a passing challenge, show every draft in full with its dependency order and ask once for approval to create the issues. An edit to the drafts requires a fresh challenge and showing the changed tickets again.

Only after explicit approval, create the approved issues in dependency order using the tracker operations from `docs/agents/issue-tracker.md`, passing bodies through stdin. Replace slice titles in **Blocked by** with the created `owner/repo#number` references as they are available. Use configured labels only when the user or invoking workflow asks for a label, and only labels that exist in the tracker config. Do not create labels, milestones, project fields, or assignments.

If a creation fails, stop and report which issues were created and which draft failed. Do not retry blindly or create duplicates.

## Report

Write `docs/reports/split-tickets-YYYY-MM-DD-<slug>.report.json` as a `ReportSchema` version 1 JSON object with these fields:

- `schemaVersion`: `1`
- `skill`: `"split-tickets"`
- `skillVersion`: skill git SHA or content hash
- `subject`: source spec path and issue set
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

Use `outcome: "pass"` after approval and issue creation, `"partial"` when complete drafts await H3, and `"blocked"` when prerequisites block drafting. If some issues were created and a later creation fails, use `outcome: "partial"`, `recommendation: "escalate"`, and `humanReview.required: true` with reason `"partial-issue-creation"`. Set `humanReview.required` to true for H3 approval, missing prerequisites, blocking open questions, high uncertainty, failed required checks, or high or critical findings, with the reasons listed.

## Unattended runs

Never ask questions. If tracker config is missing, the spec is not `active`, or blocking open questions remain, return a blocked handoff naming the exact prerequisite or decision and write an `outcome: "blocked"` report. If prerequisites are satisfied, produce the complete drafts and dependency order, write the report with `outcome: "partial"`, `recommendation: "escalate"`, and `humanReview.required: true` with reason `"H3 ticket approval"`, and state that a fresh `challenge-artifact` run with the stable artifact key comes before H3. Then stop without creating issues.

## Handoff

Report the created issue URLs or draft set, the report path, the dependency map, the source spec path, the stable artifact key, the first unblocked ticket, and the challenge report path when a challenge ran. A draft set still needs a fresh `challenge-artifact` run with the `tickets` checklist and the stable key (the source spec filename stem) before H3; when no challenge ran, report that the challenge is pending for that key instead of a path. After H3 approval and issue creation, hand off to `implement-ticket` for one ticket at a time.

## Done when

- Ticket drafts passed a fresh `challenge-artifact` run before H3 approval.
- Tickets are vertical slices, in dependency order, with testable acceptance criteria.
- Every issue links its spec and uses fully qualified issue references.
- The spec was `status: active`, and no issue was created before H3 approval.
- Only approved issues, labels, and tracker state changed.
- The handoff report exists and follows the report contract.
