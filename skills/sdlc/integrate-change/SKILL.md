---
name: integrate-change
description: Merge an approved pull request, close linked issues, and verify the resulting state after explicit H4 approval. Use after a clean review and green checks when integration is authorized. Not for implementing fixes, reviewing changes, or deploying.
---

# Integrate a change

Merge one approved pull request and verify the resulting tracker state. Own the merge and state verification only. Leave fixes to `implement-ticket`, review to `review-change`, and release or deploy to a separately authorized workflow.

## Prerequisites

Read `docs/agents/issue-tracker.md`. Attended: if it is missing, stop and ask the user to run `setup-repo`. Unattended: do not ask; write a blocked report naming the missing tracker config and `setup-repo`. Only the GitHub tracker adapter exists today. Never write tracker config, create labels, choose another tracker, or use raw `gh` for operations the config does not list. Never use `--admin`, force merge, change merge strategy, or bypass branch protection.

Resolve one GitHub pull request reference (URL, `owner/repo#number`, or `#number`) and read it with the configured PR metadata, checks, and linked issues. Before any merge, require all of these:

1. **Explicit H4 approval.** A direct user instruction to merge or integrate this named PR after review and checks, or an attached recorded human approval. A request to inspect, prepare, or assess is not approval. Unattended runs require a recorded explicit approval and never assume consent. Do not use an auto-merge opt-in; none is configured or calibrated in this library.
2. **Clean review.** Read `docs/reports/review-change-<subject-slug>-round-<n>.report.json` reports for this PR and require the latest round has `outcome: "pass"` and `recommendation: "proceed"`. If the report is missing or not passing, stop without merging and report the latest review outcome and round.
3. **Green required checks.** Read PR checks with the configured operation and require every required check has passed. If any required check is pending, failing, or missing, stop and name the exact check.
4. **Mergeable state.** Require the PR is open, `mergeable` is `MERGEABLE`, and `mergeStateStatus` is `CLEAN`. If it is blocked, dirty, behind, or unknown, stop and report the exact state.
5. **Configured operations.** Confirm the config includes the merge, PR read, PR checks, issue read, and issue close operations needed for this run. If any is missing, stop and report the gap instead of falling back to undocumented commands.

If any prerequisite fails, write the fail or blocked report and do not merge. Do not fix conflicts, edit code, push commits, or resolve review findings here.

## Merge and verify

Only when every prerequisite passes:

- Run the configured merge operation once: `gh pr merge <number> --squash --delete-branch`, mapping a qualified reference with `-R owner/repo`. Do not force, bypass, or choose another strategy. If the merge command fails, stop without retrying or forcing, read the PR state once to see whether it is still open, and write a fail or partial report with the exact error.
- Read the PR again with the configured metadata fields and require `state: "MERGED"`, a non-null `mergedAt`, and `mergeCommit.oid`. Record the merge commit and timestamp. If the merged state cannot be verified, write a partial report and stop.
- For each linked issue from `closingIssuesReferences` plus any explicit issue reference in the approved request, read it with the configured Read an issue operation. Require `state: "CLOSED"`. If it is still open, call the configured Close an issue operation once, then read it again to verify it is closed. Do not close unrelated issues.
- Update a board or release record only when the repo has a configured operation or record and the approval explicitly covered it. Otherwise record `None`. Do not create boards, labels, milestones, releases, or deployments.

## Report

Write `docs/reports/integrate-change-<subject-slug>.report.json` as a `ReportSchema` version 1 JSON object. Derive `<subject-slug>` from the PR number or reference, or a short kebab-case request label for a blocked run with no PR. Use these fields:

- `schemaVersion`: `1`
- `skill`: `"integrate-change"`
- `skillVersion`: skill git SHA or content hash
- `subject`: PR reference
- `outcome`: `"pass" | "fail" | "partial" | "blocked"`
- `recommendation`: `"proceed" | "revise" | "escalate"`
- `checks`: array of `{ "id": string, "status": "pass" | "fail" | "not_run", "evidence"?: string }`, covering `tracker-config`, `h4-approval`, `review-pass`, `checks-green`, `mergeable`, `merge`, `issues-closed`, and `post-state`
- `findings`: array of `{ "id": string, "severity": "low" | "medium" | "high" | "critical", "summary": string, "evidence": string, "location"?: string }`
- `assumptions`: array of `{ "text": string, "impact": "low" | "medium" | "high", "validation"?: string }`
- `openQuestions`: string array
- `uncertainty`: `{ "level": "low" | "medium" | "high", "basis": string, "calibration": "uncalibrated" | "calibrated", "probability"?: number }` where `probability` is `0` to `1`
- `humanReview`: `{ "required": boolean, "reasons": string[] }`
- `metrics`: object mapping namespaced strings to numbers, including `integrate.issues_closed` set to the verified closed linked issue count, and `integrate.review_round` set to the latest review round or `0` when no review report exists

Set `uncertainty.calibration` to `"uncalibrated"` unless documented calibration records exist for this exact skill version, model, and harness; if calibrated, cite those records in `uncertainty.basis`. `probability` is allowed only when calibrated. When a blocking open question exists, include it in `openQuestions` and set `humanReview.required` to true with reason `"blocking-open-question"`.

Use `outcome: "pass"` when the explicit approval, clean review, green checks, and mergeable state were verified, the merge completed through the configured operation, and the merged PR and linked issues were verified. Use `"fail"` when readable evidence shows the change is not ready (failing or pending checks, non-passing review, conflict or non-clean merge state) or the merge command fails with the PR still open; use `recommendation: "revise"` for not-ready evidence, and `"escalate"` when the review itself failed or blocked, a fix-loop cap applied, or the merge command failed. Use `"partial"` when the merge succeeded but post-state or issue closure could not be fully verified, or a failed merge left state uncertain, with `recommendation: "escalate"`. Use `"blocked"` when config, PR, access, required evidence, or explicit H4 approval is missing, with `recommendation: "escalate"`. Set `humanReview.required` to true for a blocked, failed, or partial result, missing H4 approval (reason `"H4 integration approval"`), failed checks or non-passing review, missing evidence, high uncertainty, high or critical findings, or unresolved questions.

## Unattended runs

Never ask questions. Require a recorded explicit H4 approval, the latest review report passing, green required checks, mergeable clean PR state, and configured operations. If any is missing or not met, write the blocked or fail report naming the exact gap and stop without merging. If all are present, perform the configured merge, verify the merged PR and closed issues, and write the report. Never assume consent, bypass protections, deploy, or release.

## Handoff

Report the PR URL, merge commit and timestamp, merged state, linked issue URLs and closed states, review report path and round, report path, and any board or release record updated or `None`. On `pass`, hand off to `update-knowledge` when durable facts, decisions, or terms need capture. On `fail`, hand back to `implement-ticket` or `review-change` with the failing prerequisite. On `blocked` or `partial`, stop for a human decision. Do not deploy or release.

## Done when

- Explicit H4 approval, the latest passing review report, green required checks, and mergeable clean state were verified before merging.
- Only the configured merge operation ran, once, without force or protection bypasses.
- The merged PR state, `mergedAt`, `mergeCommit.oid`, and closed linked issues were read back and verified, or a partial report names what could not be verified.
- A failed merge command stops without retry or force: if the PR is still open, the report is `fail` with `recommendation: "escalate"` and the exact error; if merge state is uncertain, it is `partial` with `recommendation: "escalate"`.
- No unrelated code, branch, issue, label, board, release, or deployment state changed.
- The integration report exists and follows the report contract.
