---
name: implement-ticket
description: Implement an approved spec mechanically with TDD. Write failing tests from the spec first, then code to pass them. Use after spec approval. Not for planning, choosing behavior, writing the spec, or reviewing the diff.
---

# Implement the approved spec

Apply one approved code-change spec in the current repository with as little thinking as possible. Own code, tests, and local commits. If the spec is missing a decision or conflicts with code, stop and route it back instead of designing in implementation.

## Read before editing

1. Read the ticket, `AGENTS.md`, the approved plan, and the approved spec. Read the latest plan and spec challenge reports and require each to be `pass` with recommendation `proceed`, confidence at or above the repo threshold (default 80), and no missing audits; stop blocked if either is missing, failing, low confidence, or missing audits. Require the plan and spec to be `status: active`. If either is missing or not active, stop and name the missing approval.
2. Read the repo code, tests, scripts, and verification commands the spec names. If the ticket is a GitHub issue, read `docs/agents/issue-tracker.md` and fetch it through configured operations; missing config stops and points to `setup-repo`.
3. Check the working tree. Stop if unrelated changes are present. Read the ticket through configured tracker operations (docs/agents/issue-tracker.md) and read its Worktree section. Operate only in the existing ticket worktree named by the ticket `## Worktree` record, verify the expected canonical path and branch match the current checkout, and never edit the main checkout branch; if the record is missing, malformed, stale, or the checkout is wrong, stops with remediation to create or enter the recorded ticket worktree or fix the ticket record. Never edit the default branch directly. Only when the ticket record is missing its worktree, create and switch to a short-lived branch derived from the ticket slug automatically; no branch permission is needed. Do not ask about branch, worktree, or local commit mechanics.
4. If the spec conflicts with current code, a test baseline fails unexpectedly, or a requirement is ambiguous, stop and route the gap to `write-plan` or `write-spec` with evidence.

## Implement with tests first

1. Write the failing tests from the spec first, exactly as specified. Run them and show they fail for the expected reason before producing code.
2. Write the minimum code needed to make those tests pass. Follow the spec's touchpoints and data shapes. Do not add behavior, refactors, or cleanup outside the spec.
3. Run the spec's verification commands and the repository checks from `AGENTS.md` or package scripts while iterating, then run the required repository checks.
4. Update current-state docs or generated files only when the spec requires it.
5. Commit locally at coherent checkpoints, including commits that address review findings. Do not ask for local commit permission. Do not push, open a pull request, close the issue, move a board, or edit unrelated labels. Stage label, blocker, and report record updates required by this skill are authorized. Push, PR creation, merge, and release actions belong to `release-change`; only `production-follow-up` may close a ticket. If the user asks to close the ticket now, route the request to `production-follow-up`.
6. Set the ticket stage label to `stage:implement` when tracker config provides it, replacing the previous stage label. Update the ticket with the implementation report link and outcome. Add `blocked` when escalating and remove it once the human resolves the blocker.

## Report

Write `docs/reports/implement-ticket-<ticket-slug>.report.json` as a `ReportSchema` version 1 JSON object with `skill: "implement-ticket"`, `subject` as the ticket reference, `outcome`, `recommendation`, `checks` covering `spec-prerequisites`, `plan-and-spec-checkers`, `tests-first`, `tests-pass`, `repo-checks`, and `scope`, `findings`, `assumptions`, `openQuestions`, `uncertainty` uncalibrated unless documented calibration exists and basis naming every missing audit, `humanReview`, and `metrics` including `implement.tests_failed_before`, `implement.tests_passed`, `implement.files_changed`, `implement.fix_round`, `implement.confidence`, and `implement.audits_missing`. Use `outcome: "pass"` when every spec test passes and required checks are green, `"partial"` when some checks remain unverified, and `"blocked"` on missing active plan/spec, missing or failing checker confidence, dirty tree, failing baseline, or a spec gap. Set `humanReview.required` true for blocked results, failed checks, missing audits, low confidence, or unresolved spec gaps.

## Escalations

When a missing product decision, access, baseline failure, or spec conflict stops work, lead with a decision overview:

- **The choice:** what stopped implementation and the decision or access needed.
- **Recommendation:** the conservative next step and why.
- **Options:** provide the missing detail, route back to plan or spec, revise scope, or stop.
- **Consequences:** the accepted action and exact next step. No fixes or pushes happen here; only allowed stage label, blocker, and report record updates occur. The working tree stays unchanged until you answer.
- **Links:** the ticket, plan, spec, failing test or missing decision, and report.

Keep it to one screen in plain language and leave out report fields and gate jargon. Never ask only "approve?".

## Unattended runs

Never ask questions. Use the ticket, plan, spec, and repo evidence to implement mechanically. Stop without speculative edits when a prerequisite, spec gap, failing baseline, or product decision blocks the work, and write the blocked report.

## Follow-up candidates

When implementation finds unrelated cleanup or an out-of-scope follow-up worth remembering, include a `## Follow-up candidates` section in the human-facing handoff with one line per candidate:

- Title: <single-line title> | Source: <single-line source>

Do not write `IDEAS.md` during a gated run. Do not add fields to `ReportSchema` version 1. The candidate is ready for a separate `ideas add --title "<title>" --source "<source>"` capture after the run, never during it.

## Handoff

Report files changed, the report path, exact commands and outcomes, failing tests shown before implementation, passing tests, any route to spec, and manual verification if useful. Record the report link on the ticket. Commit locally before handoff so `review-change` reviews a clean committed checkout whose HEAD matches the branch ref. Do not review your own work, push, or open a pull request; review belongs to `review-change` and push or release actions belong to `release-change`. Hand off to a fresh `review-change` run with the ticket, plan, spec, diff, and report.

## Done when

- The ticket stage label, report link, and blocker record were updated or the run stopped blocked.

- The approved plan and spec were present and active.
- Failing tests from the spec were written and shown failing before implementation.
- All spec tests and required checks pass, or blockers are reported with evidence.
- Changes stay inside the spec and the default branch was not edited.
- Local commits were made without asking; no push, PR, close, or unrelated tracker state changed; tracker updates were limited to stage label, blocker, and report record.
- The handoff report exists and follows the report contract.
