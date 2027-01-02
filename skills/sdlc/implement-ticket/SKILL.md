---
name: implement-ticket
description: Implement an approved spec mechanically with TDD. Write failing tests from the spec first, then code to pass them. Use after spec approval. Not for planning, choosing behavior, writing the spec, or reviewing the diff.
---

# Implement the approved spec

Apply one approved code-change spec in the current repository with as little thinking as possible. Own code, tests, and local commits. If the spec is missing a decision or conflicts with code, stop and route it back instead of designing in implementation.

## Context budget

- Start this stage in a fresh session from the compact handoff, not the prior transcript. If this session already contains a prior stage or round, stop with a fresh handoff instead of continuing. Do not continue into another stage or review cycle in this session.
- Read only the ticket, artifact and report paths, and cited files or line ranges this stage needs. Do not crawl the repo, walk full directories, or load generated, vendor, or dependency trees.
- Fresh-context subagents receive a compact context packet under about 25k tokens: exact paths with sections or line ranges, changed files and diff hunks, and prior findings. No chat history, producer defense, or pasted report bodies. Subagents never spawn subagents.
- End every handoff with a `Next session` block (ticket, next skill, artifact and report paths, one-line state, first action) and stop so the next stage starts fresh.

## Human decision overview

For a spec conflict or missing product decision, **What it does** is what implementation was about to change and the blocked slice, and **Check** is the conflicting spec and code evidence.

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

## Read before editing

1. Read the ticket, `AGENTS.md`, the approved plan, and the approved spec. Starting from stage spec run forward `pnpm dev sdlc record --ticket <n> --stage implement` requiring the spec gate pass or waiver. Starting from stage validate because validation failed run backward `pnpm dev sdlc record --ticket <n> --stage implement --reason "<validation failure route>"`; from review route to `write-spec`, not directly here; from release or follow-up stop blocked. Read the latest plan and spec challenge reports and require each to be `pass` with recommendation `proceed`, confidence at or above the repo threshold (default 80), and no missing audits; stop blocked if either is missing, failing, low confidence, or missing audits. Require the plan and spec to be `status: active`. If either is missing or not active, stop and name the missing approval.
2. Read the repo code, tests, scripts, and verification commands the spec names. If the ticket is a GitHub issue, read `docs/agents/issue-tracker.md` and fetch it through configured operations; missing config stops and points to `setup-repo`.
3. Check the working tree. Stop if unrelated changes are present. Read worktree/state and `artifacts.spec` path and hash through `pnpm dev sdlc status --ticket <n> --json`. Operate only in the recorded ticket worktree, verify the expected canonical path and branch match the current checkout, and never edit the main checkout branch; if the record is missing, malformed, stale, or the checkout is wrong, stop with remediation to create or enter the recorded ticket worktree on a short-lived branch or fix the stage record. Never edit the default branch directly. Do not ask about branch, worktree, or local commit mechanics.
4. If the spec conflicts with current code, a test baseline fails unexpectedly, or a requirement is ambiguous, stop and route the gap to `write-plan` or `write-spec` with evidence.

## Implement with tests first

1. Write the failing tests from the spec first, exactly as specified. Run them and show they fail for the expected reason before producing code.
2. Write the minimum code needed to make those tests pass. Follow the spec's touchpoints and data shapes. Do not add behavior, refactors, or cleanup outside the spec.
3. Run the spec's verification commands and the repository checks from `AGENTS.md` or package scripts while iterating, then run the required repository checks.
4. Update current-state docs or generated files only when the spec requires it.
5. Commit locally at coherent checkpoints, including commits that address review findings. Do not ask for local commit permission. Do not push, open a pull request, close the issue, move a board, or edit unrelated labels. Stage label, blocker, and report record updates required by this skill are authorized. Push, PR creation, merge, and release actions belong to `release-change`; only `production-follow-up` may close a ticket. If the user asks to close the ticket now, route the request to `production-follow-up`.
6. Stage labels mirror the stage record; at stage implement the record mirrors `stage:implement`. Use `pnpm dev sdlc record` for stage, blockers, heads, and evidence instead of editing labels by hand. Update the readable ticket record with the implementation report link and outcome. Use `pnpm dev sdlc record --ticket <n> --blocked "<reason>"` when escalating and `--clear-blocked` after resolution. Never read or write a `## Worktree` section.

## Report

Write `docs/reports/implement-ticket-<ticket-slug>.report.json` as a `ReportSchema` version 1 JSON object.

- `schemaVersion`: `1`
- `skill`: `"implement-ticket"`
- `skillVersion`: skill git SHA or content hash
- `subject`: the ticket reference such as `ticket #<n>`
- `outcome`: `pass`, `fail`, `partial`, or `blocked`
- `recommendation`: `proceed`, `revise`, or `escalate`
- `checks`: `spec-prerequisites`, `plan-and-spec-checkers`, `tests-first`, `tests-pass`, `repo-checks`, `head-match`, and `scope`, each with `status` and `evidence`
- `findings`: each with `id`, `severity`, `summary`, `evidence`, and optional `location`
- `assumptions`: `{ text, impact, validation? }`
- `openQuestions`: string array
- `uncertainty`: `{ level, basis, calibration, probability? }` with `calibration` set to `"uncalibrated"` unless documented calibration exists for this exact skill version, model, and harness, basis naming every missing audit, and `probability` allowed only when `calibrated`
- `humanReview`: `{ required, reasons }`; set `humanReview.required` true for blocked results, failed checks, missing audits, low confidence, or unresolved spec gaps
- `metrics`: `implement.tests_failed_before`, `implement.tests_passed`, `implement.files_changed`, `implement.fix_round`, `implement.confidence`, and `implement.audits_missing`

The `head-match` check evidence contains the full code head commit SHA. The `spec-prerequisites` check evidence contains the current active spec path and its recorded artifact hash from status `artifacts.spec`. Use `outcome: "pass"` when every spec test passes and required checks are green, `"partial"` when some checks remain unverified, and `"blocked"` on missing active plan/spec, missing or failing checker confidence, dirty tree, failing baseline, or a spec gap. Commit code and tests first, capture that full code head SHA, add report checks with that head and spec path/hash, then commit the implement report as an evidence-only delta and record:

```bash
pnpm dev sdlc record --ticket <n> --stage implement --implement-report docs/reports/implement-ticket-<slug>.report.json --head <code-head-sha>
```

Read worktree, heads, and spec evidence from status; do not edit labels manually.


## Escalations

When a missing product decision, access, baseline failure, or spec conflict stops work, lead with a human decision overview using the Human decision overview section.

## Unattended runs

Never ask questions. Use the ticket, plan, spec, and repo evidence to implement mechanically. Stop without speculative edits when a prerequisite, spec gap, failing baseline, or product decision blocks the work, and write the blocked report.

## Follow-up candidates

When implementation finds unrelated cleanup or an out-of-scope follow-up worth remembering, include a `## Follow-up candidates` section in the human-facing handoff with one line per candidate:

- Title: <single-line title> | Source: <single-line source>

Do not write `IDEAS.md` during a gated run. Do not add fields to `ReportSchema` version 1. The candidate is ready for a separate `ideas add --title "<title>" --source "<source>"` capture after the run, never during it.

## Handoff

Report files changed, the code head SHA, the report path, exact commands and outcomes, failing tests shown before implementation, passing tests, any route to spec, and manual verification if useful. Record the report link on the ticket with `pnpm dev sdlc record`. Commit locally before handoff so `review-change` reviews a clean committed checkout whose HEAD matches the branch ref. The local implement report commit is an evidence-only `docs/reports/` commit after the code head. Do not review your own work, push, or open a pull request; review belongs to `review-change` and push or release actions belong to `release-change`. Hand off to a fresh `review-change` run with the ticket, plan, spec, diff, and report.

## Done when

- The human decision overview passed the stop test, including the read-depth line.
- The stage record was updated through `pnpm dev sdlc record` with stage, report link, heads, evidence, and blocker state, or the run stopped blocked.

- The approved plan and spec were present and active.
- Failing tests from the spec were written and shown failing before implementation.
- All spec tests and required checks pass, or blockers are reported with evidence.
- Changes stay inside the spec and the default branch was not edited.
- Local commits were made without asking, including an evidence-only implement report commit; no push, PR, close, or unrelated tracker state changed; tracker updates went through `pnpm dev sdlc record`.
- The handoff report exists and follows the report contract.
