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

Show every draft in full with its dependency order. Ask once for approval to create the issues. An edit to the drafts requires showing the changed tickets again.

Only after explicit approval, create the approved issues in dependency order using the tracker operations from `docs/agents/issue-tracker.md`, passing bodies through stdin. Replace slice titles in **Blocked by** with the created `owner/repo#number` references as they are available. Use labels only when the user asks, and only labels that exist in the tracker config. Do not create labels, milestones, project fields, or assignments.

If a creation fails, stop and report which issues were created and which draft failed. Do not retry blindly or create duplicates.

## Report

Write `docs/reports/split-tickets-YYYY-MM-DD-<slug>.report.json` as valid `ReportSchema` JSON. Include `schemaVersion: 1`, `skill: "split-tickets"`, `skillVersion`, `subject` set to the source spec path and issue set, `outcome`, `recommendation`, `checks`, `findings`, `assumptions`, `openQuestions`, `uncertainty` with `level`, `basis`, and `calibration: "uncalibrated"` unless calibration data exists, `humanReview`, and `metrics`.

Use `outcome: "pass"` after approval and issue creation, `"partial"` when complete drafts await H3, and `"blocked"` when tracker config, spec status, or decisions block the work. Set `recommendation` to `proceed`, `revise`, or `escalate` to match. Set `humanReview.required` to true for H3 approval, missing prerequisites, or blocking open questions, with the reasons listed.

## Unattended runs

Never ask questions. If tracker config is missing, the spec is not `active`, blocking open questions remain, or approval is missing, return a blocked handoff naming the exact prerequisite or decision. Otherwise produce the complete drafts and dependency order, write the report with `outcome: "partial"` or `"blocked"` as appropriate, and stop without creating issues.

## Handoff

Report the created issue URLs or draft set, the report path, the dependency map, the source spec path, and the first unblocked ticket. Hand off to `implement-ticket` for one ticket at a time after H3 approval.

## Done when

- Tickets are vertical slices, in dependency order, with testable acceptance criteria.
- Every issue links its spec and uses fully qualified issue references.
- The spec was `status: active`, and no issue was created before H3 approval.
- Only approved issues, labels, and tracker state changed.
- The handoff report exists and follows the report contract.
