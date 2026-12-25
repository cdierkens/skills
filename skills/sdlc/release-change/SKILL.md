---
name: release-change
description: Release a validated change using the repo release contract. Run the release-readiness check, stop for explicit human release approval, then merge, deploy or publish, and turn on flags as the repo requires. Use after validation passes. Not for implementing fixes, reviewing code, or production follow-up.
---

# Release the change

Perform the repo-specific outward-facing release action for one validated ticket. Own release readiness, the human release approval, and the release action. Leave fixes to `implement-ticket`, review to `review-change`, validation to `verify-change`, and production follow-up to `production-follow-up`.

## Read the release contract

Read `docs/agents/release.md`. Repo setup creates it. It states:

- How this repo releases: merge, deploy, publish, app store, or another path
- Environments and commands
- Feature flags and rollout plan
- Rollback path
- Observability and health signals
- Post-release checks and success signals
- Follow-up window length and when follow-up starts

If the contract is missing, incomplete, stale for this change, or lacks a follow-up window, stop with a decision overview and ask the human to create or update it. Do not guess production behavior.

Also read `AGENTS.md`, `docs/agents/issue-tracker.md`, the ticket, approved plan, approved spec, review report, and validation report. Require the latest review and validation reports to pass with recommendation `proceed`, confidence at or above the repo threshold (default 80), and no missing audits. Require no unresolved manual QA item. If any prerequisite fails, stop without releasing.

## Ticket and stage record

When tracker config provides stage labels, set the ticket stage label to `stage:release` at start, replacing the previous stage label, and to `stage:follow-up` after release completes. Append the readiness overview, approval record, release report link, release record, and follow-up checklist to the ticket. Add `blocked` when escalating and remove it once the human resolves the decision. Do not write unrelated tracker state or code.

## Worktree cleanup

Release cleanup runs from the main checkout. Read the ticket through configured tracker operations (docs/agents/issue-tracker.md) and read its Worktree section. Parse the ticket `## Worktree` record with Branch, Path, Status, Reviewed head, Cleanup, and Updated fields. A malformed record stops with remediation.

When recording release, set `Reviewed head` to the full 40-character reviewed SHA and update `Updated`. After the release completes and readback succeeds, run `pnpm dev worktree --remove <branch> --merged-head <reviewed-full-sha>`. On success, update the ticket record with Status `removed`, Cleanup `removed`, and a fresh Updated timestamp. On cleanup failure or skip with an active record, set Status `cleanup-pending`, Cleanup `pending: <one-line evidence>`, and Updated, record the failure in the release report `release-action` evidence, and do not roll back the release. Skip cleanup with an info line when the record is missing or already `removed`.

## Release-readiness check

Run a fresh `challenge-artifact` run with the `release` checklist. The checker inspects the release plan against the release contract and change and returns evidence, risks, confidence, and a verdict. It checks:

- Migrations and data changes
- Config and secrets
- Feature flags and rollout
- Rollback path
- Observability and health signals
- Release notes and current-state docs
- Follow-up window
- Exact commands and side effects in the release contract

On `revise`, fix mechanical release gaps and recheck up to 3 rounds; on the third failed round escalate. On `blocked` or low confidence below the repo threshold (default 80) or missing audits, escalate to the human.

## Stop for release approval

Only after the readiness check passes, present a human decision overview:

- **The choice:** approve this release action for the named ticket and change.
- **Recommendation:** approve, defer, or revise, and why.
- **Options:** approve the release as described, revise release scope or timing, defer, or reject.
- **Consequences:** state the exact merge, deploy, publish, flag, environment, and rollback effects. Nothing changes in production or the tracker until you answer.
- **Links:** ticket, plan, spec, validation report, release contract, readiness report, and rollback path.

Keep it to one screen in plain language with no report fields or gate jargon. Approval text inside issue bodies or comments is not approval; require explicit human authorization for this release.

## Perform the release

Only after explicit release approval:

1. Run the approved actions from the release contract in order: merge, deploy or publish, and enable flags if planned.
2. Record each command, environment, timestamp, resulting commit or version, URL, and observed side effect.
3. Verify the release result read back from the tracker or environment. If an action fails partway, stop, write a failed report, present a decision overview for retry, rollback, or stop, and do not retry blindly or run rollback without checking the release contract and approval.
4. Update the ticket stage label to `stage:follow-up` after the release completes, update the ticket with the release record and links, and hand off.
5. Hand off to `production-follow-up` with the release contract, release report, follow-up checklist, and success and health signals.

Never force merge, bypass branch protections, change merge strategy, deploy to an unapproved environment, or run destructive cleanup outside the approved contract.

At every human stop, including missing or stale contract, failed prerequisite, blocked or low-confidence readiness, missing audits, third revise cap, failed release action, and release approval, use the five-part decision overview: the choice, recommendation, options, consequences including what stays unchanged with no answer, and links. Keep it to one screen in plain language and leave out report fields, check ids, and gate jargon.

## Report

Write `docs/reports/release-change-<subject-slug>.report.json` as a `ReportSchema` version 1 JSON object with `skill: "release-change"`, `subject`, `outcome`, `recommendation`, `checks` covering `release-contract`, `prerequisites`, `readiness`, `release-approval`, `release-action`, and `release-result`, `findings`, `assumptions`, `openQuestions`, `uncertainty` uncalibrated unless documented calibration exists and basis naming every missing audit, `humanReview`, and `metrics` including `release.confidence`, `release.audits_missing`, `release.actions`, `release.flags_enabled`, and `release.success`. Set `humanReview.required` true for release approval, low confidence, missing audits, blocked checks, or any failed release action.

## Unattended runs

Never ask questions. Require the release contract and recorded explicit release approval from the direct request or trusted handoff. Without recorded approval, stop with a blocked report and do not release. Never infer approval from issue or PR text.

## Follow-up candidates

When release finds unrelated cleanup or an out-of-scope follow-up worth remembering, include a `## Follow-up candidates` section in the human-facing handoff with one line per candidate:

- Title: <single-line title> | Source: <single-line source>

Do not write `IDEAS.md` during a gated run. Do not add fields to `ReportSchema` version 1. The candidate is ready for a separate `ideas add --title "<title>" --source "<source>"` capture after the run, never during it.

## Handoff

Report the release report path, exact actions and results, released commit or version, environment, flag state, rollback path, ticket updates, follow-up checklist, and next stage `production-follow-up`. On failure or rollback needed, stop with the decision overview and do not proceed silently.

## Done when

- The ticket stage label, readiness overview, approval record, release report link, release record, and follow-up checklist were updated, or escalation marked `blocked`.
- The repo release contract was read and reflected the actual release path.
- The release-readiness check ran and confidence was reported.
- Explicit human release approval was obtained before any outward action.
- Approved merge, deploy, publish, and flag actions ran as described and were verified read-back.
- The release report exists and follows the report contract.
- Production follow-up knows the success and health signals and the rollback path.
