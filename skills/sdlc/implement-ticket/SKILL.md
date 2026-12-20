---
name: implement-ticket
description: Implement one GitHub Issue or clearly scoped Quick-route change against acceptance criteria with tests and a verification pass. Use when picking up a ticket or a clear small change for code work. Not for splitting specs, reviewing existing diffs, or pushing and merging unless asked.
---

# Implement a ticket

Implement one issue or clearly scoped Quick-route change end to end in the current repository. Own code, tests, and verification. An implementation request authorizes creating or switching to a short-lived branch when on the default branch, using an existing or declared-preference isolated worktree, and making local commits at coherent checkpoints including review fixes. Leave pushes, pull request creation, merges, and tracker updates to explicit authorization or later stages.

## Read before editing

1. Read the repo `AGENTS.md`, the linked spec, usually `docs/specs/YYYY-MM-DD-<slug>.md`, and the linked plan slice when the ticket or spec links one. On the Quick route there may be no spec or plan: use the issue or direct request and its `Done when` criteria as the brief. If those criteria are missing or ambiguous, stop and ask rather than inventing scope.
2. If the ticket is a GitHub issue, read `docs/agents/issue-tracker.md` and fetch the issue through the configured operations. If the config is missing, stop and point to `setup-repo`. Pasted ticket text or a direct request with acceptance criteria can proceed without tracker config.
3. Read the code, tests, and verification commands around the change. Restate the acceptance criteria and the first failing test or reproduction you will use.
4. If the ticket conflicts with the spec or code, or a material requirement is missing, stop and ask. In an unattended run, report the exact blocker instead of guessing.
5. Check the working tree. Stop if unrelated changes are present. Never edit the default branch directly. If you are on the default branch, create and switch to a short-lived branch derived from the issue or request slug automatically and continue; no branch permission is needed. Follow an explicit user or repo worktree preference when present, and use an existing isolated worktree instead of creating another. Otherwise working in place on a short-lived branch is fine. Do not ask the user to approve branch or worktree mechanics.

## Implement

- Keep the change scoped to the ticket or request. Record unrelated cleanup as a follow-up.
- For behavior changes, add a failing test or concrete reproduction first, then the minimum code to make it pass. For non-behavioral changes, explain why a test is not applicable.
- Run the smallest relevant check while iterating, then the repository verification commands from `AGENTS.md` or package scripts. Do not skip failing tests or required checks.
- Update current-state docs or references when the change makes them false.
- Commit locally at coherent checkpoints as part of implementation, including commits that address review findings, so `verify-change` and `review-change` can run on a clean committed checkout. Do not ask for local commit permission. Do not push, open a pull request, close an issue, move a board column, or edit labels unless the user explicitly asks or a later integration approval authorizes it.
- On the Quick route, record the route choice and skipped Full-route gates in the handoff report assumptions or issue note. If a Quick change triggers a Full-route escalation condition, stop the quick path, record the trigger, and begin the earliest needed Full-route stage (for example `discover`, `write-spec`, or H-Escalate for missing product criteria) instead of guessing.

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

Use `outcome: "pass"` when criteria are met and required checks pass, `"partial"` when some work or verification remains unverified, and `"blocked"` on a product decision, missing access, dirty tree, failing baseline, or unresolved Quick-route escalation trigger. Set `recommendation` to `proceed`, `revise`, or `escalate` to match. Set `humanReview.required` to true for blockages, failed required checks, high uncertainty, high or critical findings, missing evidence, or unresolved product decisions.

## Gate briefs

When a missing product decision, access, baseline failure, or route-scope conflict requires H-Escalate, present a decision brief before the question:

- **Decision:** the exact missing decision, access, or route-scope choice and choice requested.
- **Recommendation:** the conservative next step and why.
- **If approved:** the exact action to take, such as escalating to the Full route or implementing after the missing decision is supplied.
- **Not included:** no fixes, commits, pushes, PRs, or tracker writes beyond the approved scope.
- **Evidence:** ticket or request, spec and plan when present, `AGENTS.md`, working-tree status, route choice, and the failing test or missing decision with links.
- **Risks and unknowns:** failure impact, uncertainty, route scope, and reversibility.
- **Alternatives:** provide the missing detail, revise scope, escalate route, or stop.
- **Default:** no answer leaves the working tree unchanged.
- **Answer:** `provide <decision or access>`, `revise <scope>`, `escalate <route>`, or `stop`.

Keep it to one screen and link full artifacts. Never ask only "approve?" without this context.

## Follow-up candidates

When the run finds unrelated cleanup or an out-of-scope follow-up worth remembering, include a `## Follow-up candidates` section in the human-facing handoff with one line per candidate:

- Title: <single-line title> | Source: <single-line source>

Do not write `IDEAS.md` during a gated run. Do not add fields to `ReportSchema` version 1. The candidate is ready for a separate `ideas add --title "<title>" --source "<source>"` capture after the run, never during it. Record unrelated cleanup as a follow-up candidate in the handoff, not a code or config change in this run.

## Unattended runs

Do not ask questions. Use evidence from the ticket, spec, plan, and repo to proceed. Branch creation and local commits are authorized, so do not block on them. Stop without speculative edits when a product decision, missing access, route-scope decision, or failing baseline blocks the work, and write the blocked report.

## Handoff

Report files changed, the report path, exact checks and outcomes, each acceptance criterion as pass/fail/unverified, manual verification steps if useful, route choice and skipped Full-route gates when Quick, follow-ups, and any blocker. When fixing review findings, include the prior review report path and round number in the handoff. Commit implementation and review fixes locally before handoff so `verify-change` and `review-change` run on a clean committed checkout whose HEAD matches the branch ref; `verify-change` ignores only exact `docs/reports/*.report.json` paths. Push or open a PR only when explicitly authorized. Hand off to `verify-change` with the branch or PR reference, ticket or request, spec and plan when present, and report path. `review-change` follows once verification passes.

## Done when

- The implementation resolves the ticket or request acceptance criteria or reports what remains blocked.
- Relevant tests and repository checks pass, or failures are reported with evidence.
- Changes stay inside the ticket or request scope and the default branch was not edited.
- A short-lived branch and local commits, including review fixes, were made without asking; no push, PR, or tracker update happened without explicit permission or H4 authorization.
- Route choice and skipped Full-route gates are noted when the Quick route was used.
- The handoff report exists and follows the report contract.
