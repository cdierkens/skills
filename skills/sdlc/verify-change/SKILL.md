---
name: verify-change
description: Validate the built result against the plan acceptance criteria through repository checks, acceptance and end-to-end tests, migration dry runs, and manual QA asks. Use after multi-lens review passes and before release. Not for code review, fixing failures, or deploying.
---

# Validate the built result

Observe the built result against the plan's acceptance criteria and verification commands. Own validation evidence and manual QA tracking. Leave fixes to `implement-ticket`, diff review to `review-change`, and release to `release-change`.

## Ticket and stage record

When tracker config provides stage labels, set the ticket stage label to `stage:validate` at start, replacing the previous stage label. Update the ticket Manual QA checklist, validation overview, verdict, confidence, and report link. Add `blocked` when escalating and remove it once the human resolves the decision. Do not write code, plans, specs, or unrelated tracker state.

## Before running

Read the ticket through configured tracker operations (docs/agents/issue-tracker.md) and read its Worktree section. Verify the current checkout matches the ticket `## Worktree` record before validation. On a missing, malformed, stale, or wrong checkout, stops blocked with remediation to enter the recorded worktree or fix the ticket record.

1. Read `AGENTS.md`, package scripts, repo verification docs, the ticket, the approved plan, the approved spec, and review reports. If the ticket is a GitHub issue, read `docs/agents/issue-tracker.md` and fetch it through configured operations; missing config stops and points to `setup-repo`.
2. Require the latest review report to be `outcome: "pass"` with `recommendation: "proceed"`, confidence at or above the repo threshold (default 80), and no missing audits. If not, stop and name the review gap.
3. Resolve the change: PR reference, local branch, or supplied files. For a branch or PR, require a clean checkout using `git status --porcelain --untracked-files=all`, ignoring only exact `docs/reports/*.report.json` paths, and verify the full 40-character reviewed commit SHA in `head-match`. Stop blocked on dirty tree or HEAD mismatch.
4. Record every required verification command from the plan, spec, `AGENTS.md`, and package scripts. Do not drop checks, skip failures, install tools, edit code, or replace evidence with judgment.

## Run validation

1. Run each required command from the repo root and record exact command, exit code, and outcome.
2. Run acceptance and end-to-end tests required by the plan, migration dry runs where migrations exist, and any smoke or integration checks the plan names.
3. Map every acceptance criterion to concrete evidence: pass, fail, or not_run with what is needed.
4. Identify required manual QA. Add or update the ticket's `## Manual QA` checklist with concrete steps and expected results. Low confidence or missing manual QA escalates to the human with a decision overview; never claim manual QA passed without human confirmation.
5. Return evidence, overall confidence, missing audits, and any failed or unverified criterion.

## Report

Write `docs/reports/verify-change-<subject-slug>.report.json` as a `ReportSchema` version 1 JSON object with `skill: "verify-change"`, `subject`, `outcome`, `recommendation`, `checks` including `head-match`, one `command-<name>` per required command, one `criterion-<n>` per acceptance criterion, and `manual-qa`, `findings`, `assumptions`, `openQuestions`, `uncertainty` uncalibrated unless documented calibration exists and basis naming every missing audit, `humanReview`, and `metrics` including `verify.checks_run`, `verify.checks_failed`, `verify.criteria_total`, `verify.criteria_verified`, `verify.manual_qa_required`, `verify.confidence`, and `verify.audits_missing`.

Use `outcome: "pass"` when all required checks and criteria pass and no manual QA remains, `"fail"` when any check or criterion fails, `"partial"` when no failure is observed but manual QA or a non-environment criterion remains not_run, and `"blocked"` when the change, checkout, review pass, or required evidence cannot be established. Map pass to `proceed`, fail to `revise`, and partial or blocked to `escalate`. Set `humanReview.required` true for failed checks, manual QA, partial or blocked validation, missing evidence, missing audits, low confidence, or high or critical findings. Name every missing audit in `uncertainty.basis` and escalate whenever an audit is missing, even when observed checks pass.

## Gate overview

When validation needs a human decision, manual QA, or a missing runtime, access, or waiver, lead with a decision overview:

- **The choice:** the exact validation gap, manual QA ask, or choice requested.
- **Recommendation:** supply the missing environment, run the manual QA, revise the change, or accept a named waiver, and why.
- **Options:** provide access, run manual QA, fix the change, waive a named criterion, or stop.
- **Consequences:** the exact next command or handoff. No code edits, fixes, reviews, commits, or tracker writes happen here. The change stays unreleased until you answer.
- **Links:** validation report, diff, criteria, and manual QA checklist.

Keep it to one screen in plain language and leave out report fields and gate jargon.

## Unattended runs

Never ask questions. Run every available check, record missing environments and unverified criteria, and write the report. Do not claim manual QA passed. Required ticket record updates still apply. On pass with no manual QA required, hand off to `release-change`; on failure, hand off to `implement-ticket`; on partial or blocked, stop and write the blocked or partial report.

## Follow-up candidates

When validation finds unrelated cleanup or an out-of-scope follow-up worth remembering, include a `## Follow-up candidates` section in the human-facing handoff with one line per candidate:

- Title: <single-line title> | Source: <single-line source>

Do not write `IDEAS.md` during a gated run. Do not add fields to `ReportSchema` version 1. The candidate is ready for a separate `ideas add --title "<title>" --source "<source>"` capture after the run, never during it.

## Handoff

Report the report path, exact commands and outcomes, verified commit SHA, each criterion result, manual QA asks recorded in the ticket, confidence, missing evidence, and ticket record updates. On pass, hand off to `release-change` with the ticket, plan, spec, review report, validation report, and manual QA state. Never merge or release.

## Done when

- The ticket stage label, Manual QA checklist, validation overview, verdict, confidence, and report link were updated, or escalation marked `blocked`.
- The change passed multi-lens review with adequate confidence.
- Every required command ran with command, exit code, and outcome recorded, or a blocker names why it could not run.
- Every acceptance criterion maps to evidence or an explicit not_run note.
- Required manual QA steps are in the ticket checklist and any unresolved ask is escalated.
- The validation report exists and follows the report contract.
- No code, tests, docs, config, branch, commit, or unrelated tracker state changed.
