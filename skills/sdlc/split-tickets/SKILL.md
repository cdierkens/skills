---
name: split-tickets
description: Break an approved spec into small vertical GitHub Issues with acceptance criteria and dependency order. Use after write-spec or when a spec needs actionable tickets. Not for writing the spec, implementing tickets, or creating duplicate local backlog files.
---

# Split a spec into tickets

Turn one approved spec into the smallest useful set of vertical slices and create GitHub Issues only after showing the complete drafts and getting explicit approval.

## Prerequisites

Read `docs/agents/issue-tracker.md`. If it is missing, stop and ask the user to run `setup-repo` first. Only the GitHub Issues adapter exists today. Never write tracker config, create labels, or use another tracker on your own.

Read the spec from the user's path or the latest active spec in `docs/specs/`. If blocking open questions remain, stop and name them before splitting.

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

## Unattended runs

Without a human to approve, produce the complete drafts and dependency order, then stop without creating issues.

## Handoff

Report the created issue URLs, the dependency map, the source spec path, and the first unblocked ticket. Hand off to `implement-ticket` for one ticket at a time.

## Done when

- Tickets are vertical slices, in dependency order, with testable acceptance criteria.
- Every issue links its spec and uses fully qualified issue references.
- No issue was created before approval.
- Only approved issues, labels, and tracker state changed.
