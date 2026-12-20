---
name: review-change
description: Review a diff, branch, or pull request for concrete defects, missing tests, and spec mismatches, returning only evidence-backed findings. Use before merging a change or when asked for code review. Not for implementing fixes, assessing review feedback you received, or applying changes.
---

# Review a change

Review the supplied change against its ticket or spec and the repository rules. Run in a fresh context, not as the implementer's continuation. Report only defects a concrete scenario supports. Do not edit code, create or switch branches, commit, push, post comments, approve, request changes, or merge.

## 1. Resolve the artifact

- A pull request URL or reference (`owner/repo#number`, or `#number` resolved to the current repo): read `docs/agents/issue-tracker.md` and use the configured read-only PR operations for PR metadata, diff, linked issues, and checks. Attended: stop and point to `setup-repo` if tracker config is missing. Unattended: do not ask; return the blocked result with that remediation.
- A branch: require a clean working tree using `git status --porcelain --untracked-files=all`, ignoring only exact report-file paths matching `docs/reports/*.report.json`; any other entry blocks. Require the current checkout's `git rev-parse --abbrev-ref HEAD` equals the requested branch and `git rev-parse HEAD` equals `git rev-parse <branch>`; block with `head-match` `fail` naming both SHAs on any ref mismatch, and record `head-match` `not_run` with the dirty-tree reason on a dirty tree. Review the diff against the repository's default branch, or the target the user named. No tracker config is needed.
- Supplied files or diff text with no commit: review exactly that artifact and record `head-match` `not_run` with the no-commit reason. A description covers only the behavior it states.

If the core artifact cannot be retrieved or does not exist, stop with a blocked result naming the missing diff, PR, files, or access. Do not write `No findings.` in that case.

Read the repository `AGENTS.md`, the linked ticket or spec, the plan when available, verification evidence from `docs/reports/verify-change-<subject-slug>.report.json` when present or supplied by the caller (commands and outcomes), and the full files around changed lines when the checkout is available. Do not accept the implementer's summary as evidence. If auxiliary context is unavailable after reviewing the diff, say what is unverified instead of guessing. If verification evidence is missing, record `verification-gate` and the relevant checks as `not_run` with what is needed; do not assume checks passed. For a committed PR or branch, a missing verification report cannot lead to a clean `pass`: record `verification-gate` `not_run` and stop `blocked`/`escalate` naming the missing verification. For supplied text or files with no commit and no verification report, a clean review may still `pass` with `head-match` and `verification-gate` both `not_run`. For a PR reference, read `headRefOid` from PR metadata; if a local checkout is used, require local `HEAD` equals it and require the same `git status --porcelain --untracked-files=all` cleanliness check as a branch, ignoring only exact `docs/reports/*.report.json` paths. Stop blocked on HEAD mismatch with `head-match` `fail` naming both SHAs, or on a dirty checkout with `head-match` `not_run` and the dirty-tree reason. When a reviewed commit SHA exists and a verification report is present, require its `head-match` check has `status: "pass"` and `evidence` equal to the reviewed SHA; on non-pass or mismatch stop blocked with `head-match` `fail` naming both SHAs. When the reviewed artifact has no commit (supplied text/files), accept a verification report `head-match` `not_run` with a no-commit reason and do not invent SHAs. For any present verification report, map the verification gate by `outcome` and `recommendation` first: `verification-gate` passes only when `outcome: "pass"`, `recommendation: "proceed"`, `humanReview.required: false`, and `head-match` matches the reviewed commit. If `outcome` is `"blocked"` or `recommendation` is `"escalate"`, record `verification-gate` `fail` and return review `blocked`/`escalate`. Otherwise if `outcome` is `"partial"` or `"fail"` (with `recommendation: "revise"`), record `verification-gate` `fail` and return review `fail`/`revise`. If `outcome` is `"pass"` and `recommendation` is `"proceed"` but `humanReview.required` is true, `head-match` does not match, or a check fails, record `verification-gate` `fail` and return review `blocked`/`escalate`. A non-passing verification report's own `humanReview.required` does not change the outcome/recommendation mapping; it only blocks an otherwise passing verification report.

## 2. Review the change

Check in this order:

1. **Spec fit:** does the change meet every acceptance criterion and avoid out-of-scope behavior?
2. **Correctness:** logic errors, edge cases, error handling, state or data integrity, security, and concurrency.
3. **Tests:** do tests verify meaningful behavior, and would they fail if the defect were present?
4. **Integration:** callers, siblings, contracts, generated files, migrations, and docs affected by the change.
5. **Simplicity:** duplication or unnecessary abstraction with a concrete maintenance cost.

Do not report style preferences, hypothetical issues without a realistic trigger, or problems in unchanged code unless the change makes them harmful.

For each candidate finding, identify:

- The file and line, or the exact artifact location.
- The concrete input, state, or workflow that fails.
- The observable consequence.
- A specific fix direction.

Drop any candidate you cannot support with evidence. Deduplicate findings that share one root cause.

## 3. Report

Rank engineering and spec findings together by impact using the report contract severities:

- **critical:** data loss, security breach, or a broad production failure.
- **high:** a real behavior failure, missing acceptance criterion, or broken test.
- **medium:** a concrete defect with limited scope.
- **low:** a small but concrete defect worth fixing.

Keep each finding to one paragraph. Put the triggering scenario, consequence, and fix direction in `summary`; use `evidence` for `file:line` or the observed artifact and `location` for the affected file or section. If the diff was reviewed and no supported finding remains, write `No findings.` and list checks run. If the core artifact was unavailable, write `Blocked:` with what is missing and what is needed instead.

Resolve the report round before reviewing. Existing round reports are `docs/reports/review-change-<subject-slug>-round-<n>.report.json`. Set the new round to one more than the highest existing round, or 1 when none exist. Write `docs/reports/review-change-<subject-slug>-round-<n>.report.json` as a `ReportSchema` version 1 JSON object, never overwriting an earlier round. Use these fields:

- `schemaVersion`: `1`
- `skill`: `"review-change"`
- `skillVersion`: skill git SHA or content hash
- `subject`: PR reference, branch, or artifact name
- `outcome`: `"pass" | "fail" | "partial" | "blocked"`
- `recommendation`: `"proceed" | "revise" | "escalate"`
- `checks`: array of `{ "id": string, "status": "pass" | "fail" | "not_run", "evidence"?: string }`, including `head-match` with status `pass` and the exact full 40-character reviewed commit SHA as `evidence` when a PR or local commit was reviewed, status `fail` with both SHAs on a mismatch, or status `not_run` with a reason for supplied text with no commit or a dirty tree; and `verification-gate` with status `pass` only when a present verification report passes with no human review and matching head, `fail` when its `outcome`/`recommendation`, human-review state, checks, or `head-match` blocks, or `not_run` when no verification report was provided
- `findings`: array of `{ "id": string, "severity": "low" | "medium" | "high" | "critical", "summary": string, "evidence": string, "location"?: string }`
- `assumptions`: array of `{ "text": string, "impact": "low" | "medium" | "high", "validation"?: string }`
- `openQuestions`: string array
- `uncertainty`: `{ "level": "low" | "medium" | "high", "basis": string, "calibration": "uncalibrated" | "calibrated", "probability"?: number }` where `probability` is `0` to `1`
- `humanReview`: `{ "required": boolean, "reasons": string[] }`
- `metrics`: object mapping namespaced strings to numbers, including `review.round` set to `<n>`

Set `uncertainty.calibration` to `"uncalibrated"` unless documented calibration records exist for this exact skill version, model, and harness; if calibrated, cite those records in `uncertainty.basis`. `probability` is allowed only when calibrated. When a blocking open question exists, include it in `openQuestions` and set `humanReview.required` to true with reason `"blocking-open-question"`.

Use `outcome: "pass"` for a clean review when any present verification report also passes (`verification-gate` passes) and no supported findings remain, or for supplied text or files with no commit and no verification report when `head-match` and `verification-gate` are both `not_run`; review-level `humanReview.required: true` (for example high uncertainty, missing evidence, or open questions) may coexist with `pass` and `recommendation: "proceed"` and is resolved or waived at H4. Use `"partial"` or `"fail"` for supported findings. Use `"blocked"` only when the core artifact is unavailable, a committed PR or branch has a HEAD/`head-match` mismatch, dirty tree, missing checkout, or missing verification report, or a present verification report blocks or requires escalation. Set `recommendation` to `proceed` for `outcome: "pass"`, `revise` for a findings result (`partial` or non-cap `fail`), and `escalate` for `blocked` or the fix-loop cap (`outcome: "fail"` with reason `"fix-loop-cap"`). After 2 rounds without a clean review, stop with `outcome: "fail"`, `recommendation: "escalate"`, `humanReview.required: true`, and reason `"fix-loop-cap"`. Set `humanReview.required` to true for high or critical findings, blocked reviews, failed required checks or verification gate, high uncertainty, missing evidence, or unresolved questions, with the reasons listed.

## Gate briefs

When the fix-loop cap or an H-Escalate blocker needs a human decision, present a decision brief before the question:

- **Decision:** the review outcome or fix-loop decision and exact choice requested.
- **Recommendation:** fix specific findings, accept a documented risk, or stop, with why.
- **If approved:** the concrete next action, such as routing accepted findings to implement-ticket and re-running verify and review.
- **Not included:** no code edits, commits, approvals, PR comments, or merges by this skill.
- **Evidence:** links to the diff, latest review report, verification report, findings, and round count.
- **Risks and unknowns:** unresolved defects, severity, verification gaps, and remaining review budget.
- **Alternatives:** fix named findings, dispute a finding with evidence, accept risk with reason, or stop.
- **Default:** no answer leaves the change unmerged and stops.
- **Answer:** `fix <finding ids>`, `dispute <finding id with evidence>`, `accept risk <reason>`, or `stop`.

Keep it to one screen and link full artifacts. Never ask only "approve?" without this context.

## Follow-up candidates

When review finds unrelated cleanup or an out-of-scope follow-up worth remembering, include a `## Follow-up candidates` section in the human-facing handoff with one line per candidate:

- Title: <single-line title> | Source: <single-line source>

Do not write `IDEAS.md` during a gated run. Do not add fields to `ReportSchema` version 1. The candidate is ready for a separate `ideas add --title "<title>" --source "<source>"` capture after the run, never during it. Preserve the no-edit and clean-tree rules above.

## Unattended runs

Never ask questions. Review what is available, mark missing auxiliary evidence as unverified, and include only supported findings. If the core artifact is unavailable, write the blocked report and do not return `No findings.`. Return the report text and write the report file; posting comments is a separate action owned by another stage or a human, never an exception here.

## Handoff

For accepted findings, hand off to `implement-ticket` to fix them, including the current findings report path and round number, then re-run `verify-change` and a fresh review. After 2 rounds without a clean review, stop and write `outcome: "fail"`, `recommendation: "escalate"`, `humanReview.required: true`, and reason `"fix-loop-cap"`. After a clean review with green checks, stop at H4 before `integrate-change`, handing off the PR reference, latest review report path and round, and verification report path for explicit H4 approval. Report the findings report path and round count.

## Done when

- Every finding has a location, triggering scenario, consequence, and fix direction.
- No unsupported speculation or style nit remains.
- The review states unverified areas when auxiliary context was unavailable, or blocked when the core artifact was unavailable or HEAD/`head-match` mismatched.
- `head-match` records the reviewed commit SHA, a blocked mismatch with both SHAs, dirty-checkout `not_run` with its reason, or `not_run` for supplied text without a commit.
- `verification-gate` records pass, fail, or not_run for the verification report and its result is reflected in the review outcome.
- The findings report exists and follows the report contract.
- No code, git state, or tracker state changed.
