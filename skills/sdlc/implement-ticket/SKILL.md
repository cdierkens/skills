---
name: implement-ticket
description: Implement one GitHub Issue against its spec, linked plan, and acceptance criteria with tests and a verification pass. Use when picking up a ticket for code changes. Not for splitting specs, reviewing existing diffs, or committing and pushing unless asked.
---

# Implement a ticket

Implement one issue end to end in the current repository. Own code, tests, and verification. Leave branch creation, commits, pushes, review, and tracker updates to the user or a later stage unless explicitly authorized.

## Read before editing

1. Read the repo `AGENTS.md`, the linked spec, usually `docs/specs/YYYY-MM-DD-<slug>.md`, and the linked plan slice when the ticket or spec links one.
2. If the ticket is a GitHub issue, read `docs/agents/issue-tracker.md` and fetch the issue through the configured operations. If the config is missing, stop and point to `setup-repo`. Pasted ticket text with acceptance criteria can proceed without tracker config.
3. Read the code, tests, and verification commands around the change. Restate the acceptance criteria and the first failing test or reproduction you will use.
4. If the ticket conflicts with the spec or code, or a material requirement is missing, stop and ask. In an unattended run, report the exact blocker instead of guessing.
5. Check the working tree. Stop if unrelated changes are present. Never edit the default branch directly. If you are on the default branch, stop and ask permission to create and switch to a short-lived branch; unattended runs return a blocked handoff naming the default branch and the permission needed. Do not create or switch branches without explicit permission.

## Implement

- Keep the change scoped to the ticket. Record unrelated cleanup as a follow-up.
- For behavior changes, add a failing test or concrete reproduction first, then the minimum code to make it pass. For non-behavioral changes, explain why a test is not applicable.
- Run the smallest relevant check while iterating, then the repository verification commands from `AGENTS.md` or package scripts. Do not skip failing tests or required checks.
- Update current-state docs or references when the change makes them false.
- Do not create or switch branches, commit, push, open a pull request, close an issue, move a board column, or edit labels unless the user explicitly asks. If a caller grants those permissions, do only what was authorized.

## Report

Write `docs/reports/implement-ticket-<issue-number>.report.json` as a `ReportSchema` version 1 JSON object, using a short ticket slug instead of a number when the ticket has no number:

- `schemaVersion`: `1`
- `skill`: `"implement-ticket"`
- `skillVersion`: skill git SHA or content hash
- `subject`: ticket reference or title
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

Use `outcome: "pass"` when criteria are met and required checks pass, `"partial"` when some work or verification remains unverified, and `"blocked"` on a product decision, missing access, dirty tree, default-branch permission, or failing baseline. Set `recommendation` to `proceed`, `revise`, or `escalate` to match. Set `humanReview.required` to true for blockages, failed required checks, high uncertainty, high or critical findings, missing evidence, or unresolved product decisions.

## Gate briefs

When a missing product decision, access, baseline failure, or branch permission requires H-Escalate, present a decision brief before the question:

- **Decision:** the exact missing decision, access, or permission and choice requested.
- **Recommendation:** the conservative next step and why.
- **If approved:** the exact action to take, such as switching branches or implementing after the missing decision is supplied.
- **Not included:** no fixes or commits beyond the approved scope, no push, PR, or tracker writes.
- **Evidence:** ticket, spec, plan, `AGENTS.md`, working-tree status, and the failing test or missing decision with links.
- **Risks and unknowns:** failure impact, uncertainty, and reversibility.
- **Alternatives:** provide the missing detail, revise scope, or stop.
- **Default:** no answer leaves the working tree unchanged.
- **Answer:** `provide <decision or access>`, `approve branch <name>`, `revise <scope>`, or `stop`.

Keep it to one screen and link full artifacts. Never ask only "approve?" without this context.

## Follow-up candidates

When the run finds unrelated cleanup or an out-of-scope follow-up worth remembering, include a `## Follow-up candidates` section in the human-facing handoff with one line per candidate:

- Title: <single-line title> | Source: <single-line source>

Do not write `IDEAS.md` during a gated run. Do not add fields to `ReportSchema` version 1. The candidate is ready for a separate `ideas add --title "<title>" --source "<source>"` capture after the run, never during it. Record unrelated cleanup as a follow-up candidate in the handoff, not a code or config change in this run.

## Unattended runs

Do not ask questions. Use evidence from the ticket, spec, and repo to proceed. Stop without speculative edits when a product decision, missing access, branch permission, or failing baseline blocks the work, and write the blocked report.

## Handoff

Report files changed, the report path, exact checks and outcomes, each acceptance criterion as pass/fail/unverified, manual verification steps if useful, follow-ups, and any blocker. When fixing review findings, include the prior review report path and round number in the handoff. Hand off to `verify-change` with the branch or PR reference, ticket, spec, plan, and report path for a fresh verification run; `verify-change` requires a committed checkout whose HEAD matches that ref and ignores only `docs/reports/*.report.json` when checking cleanliness, so commit or push only when explicitly authorized or report that commit permission is needed before verification. `review-change` follows once verification passes.

## Done when

- The implementation resolves the ticket's acceptance criteria or reports what remains blocked.
- Relevant tests and repository checks pass, or failures are reported with evidence.
- Changes stay inside the ticket scope and the default branch was not edited.
- No branch creation, branch switch, commit, push, PR, or tracker update happened without explicit permission.
- The handoff report exists and follows the report contract.
