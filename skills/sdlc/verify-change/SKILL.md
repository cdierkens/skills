---
name: verify-change
description: Run deterministic repository checks against a change and map each acceptance criterion to pass, fail, or not_run evidence. Use after implement-ticket and before review-change. Not for code review, fixing failures, or merging.
---

# Verify a change

Run the repository checks for one change and map each acceptance criterion to concrete evidence. Own verification evidence and the verification report. Leave fixes to `implement-ticket`, quality judgment to `review-change`, and integration to `integrate-change`.

## Before running

1. Read `AGENTS.md`, package scripts, repo verification docs, the linked spec, the linked plan slice when present, and the ticket acceptance criteria. If the ticket is a GitHub issue, read `docs/agents/issue-tracker.md` and fetch it through the configured read-only operations; if config is missing, stop and point to `setup-repo` unless pasted ticket criteria are supplied.
2. Resolve the change: a PR reference through configured read-only PR operations (metadata including `headRefOid`, diff, checks), a local branch diff against the default branch, or supplied diff/files. If the core change or acceptance criteria cannot be retrieved, write a blocked report naming what is missing. Do not invent criteria or evidence. For a PR or local branch, require a clean checkout: run `git status --porcelain --untracked-files=all` and ignore only exact report-file paths matching `docs/reports/*.report.json`; any other tracked or untracked change blocks because it is not in the recorded commit. For a PR, require a local checkout whose `git rev-parse HEAD` equals the PR `headRefOid`; if no checkout exists, the tree is dirty, or HEAD differs, stop with a blocked report and do not run checks on unverified code. For a local branch, require current branch `git rev-parse --abbrev-ref HEAD` equals the requested branch and `git rev-parse HEAD` equals `git rev-parse <branch>`; block on any mismatch. Record the verified full 40-character commit SHA in `head-match` as `pass` only after the clean-checkout and ref check; for a SHA mismatch record `head-match` `fail` with both SHAs, and for missing checkout or dirty tree record `not_run` with the exact reason. For supplied diff/files with no commit, record `head-match` `not_run` with the reason and do not return `pass`.
3. Record every required repository check as an exact command from `AGENTS.md`, package scripts, or the plan slice. Do not drop a required check, skip a failing test, install tools, change config, or replace a command with model judgment.
4. If the environment prevents running a required check (missing runtime, dependency, access, or service), stop with a blocked result naming the check, exact error, and what is needed. Do not claim pass or demote the check to optional.

## Run and map evidence

- Run each required command from the repo root and record the exact command, exit code, and concise outcome. Do not re-run until green or hide failures.
- For each acceptance criterion, cite the command, test name, file and line, or observed output that proves it. Mark it `pass` when evidence proves it, `fail` when evidence contradicts it, and `not_run` when no check covers it or evidence could not be produced. State what is needed for `not_run`.
- Map failed commands to the affected acceptance criteria. Record untested assumptions with validation steps.
- Do not edit code, tests, docs, config, branches, commits, or tracker state. Do not post results as comments. Do not review style, design, or speculative defects; that belongs to `review-change`.

## Report

Write `docs/reports/verify-change-<subject-slug>.report.json` as a `ReportSchema` version 1 JSON object. Derive `<subject-slug>` from the PR or issue number, branch slug, or a short kebab-case request label. For a blocked run with no change, derive the slug from the request and still write the report. Use these fields:

- `schemaVersion`: `1`
- `skill`: `"verify-change"`
- `skillVersion`: skill git SHA or content hash
- `subject`: PR reference, branch, or change label
- `outcome`: `"pass" | "fail" | "partial" | "blocked"`
- `recommendation`: `"proceed" | "revise" | "escalate"`
- `checks`: array of `{ "id": string, "status": "pass" | "fail" | "not_run", "evidence"?: string }`, with one entry per required command (`command-<name>`), acceptance criterion (`criterion-<n>`), and a `head-match` entry whose `evidence` is the exact full 40-character verified commit SHA on `pass`, both SHAs on a mismatch `fail`, or the missing-checkout/dirty-tree/no-commit reason on `not_run`
- `findings`: array of `{ "id": string, "severity": "low" | "medium" | "high" | "critical", "summary": string, "evidence": string, "location"?: string }`
- `assumptions`: array of `{ "text": string, "impact": "low" | "medium" | "high", "validation"?: string }`
- `openQuestions`: string array
- `uncertainty`: `{ "level": "low" | "medium" | "high", "basis": string, "calibration": "uncalibrated" | "calibrated", "probability"?: number }` where `probability` is `0` to `1`
- `humanReview`: `{ "required": boolean, "reasons": string[] }`
- `metrics`: object mapping namespaced strings to numbers, including `verify.checks_run` (count of `command-*` checks with status `pass` or `fail`), `verify.checks_failed` (count of `command-*` checks with status `fail`), `verify.criteria_total` (count of `criterion-*` checks), and `verify.criteria_verified` (count of `criterion-*` checks with status `pass`)

Set `uncertainty.calibration` to `"uncalibrated"` unless documented calibration records exist for this exact skill version, model, and harness; if calibrated, cite those records in `uncertainty.basis`. `probability` is allowed only when calibrated. When a blocking open question exists, include it in `openQuestions` and set `humanReview.required` to true with reason `"blocking-open-question"`.

Use `outcome: "pass"` when a clean checkout with a passing `head-match` was verified, every required check ran and passed, and every criterion has passing evidence; `"fail"` when any required check or criterion fails with evidence; `"partial"` when no failure is observed but a non-environment gap leaves a criterion `not_run` (for example manual-only QA) or supplied diff/files have no commit (`head-match` `not_run`); and `"blocked"` when the environment, change, clean checkout, HEAD match, ticket criteria, required checks, or required evidence cannot be established. An environment preventing a required check, missing or dirty checkout, missing checkout for a PR, or HEAD mismatch is always `blocked`. Map `pass` to `recommendation: "proceed"`, `fail` to `"revise"`, and `partial` or `blocked` to `"escalate"`. Set `humanReview.required` to true for any failed required check or criterion, partial or blocked verification, missing evidence, high uncertainty, or high or critical findings, with the reasons listed.

## Gate briefs

When verification is partial, blocked, or missing a runtime, access, or criterion decision and needs H-Escalate, present a decision brief before the question:

- **Decision:** the exact verification gap or choice requested.
- **Recommendation:** supply the missing environment, revise the change, or accept a specific waiver, with why.
- **If approved:** the concrete next command or handoff to run.
- **Not included:** no code edits, fixes, reviews, commits, or tracker writes.
- **Evidence:** links to the verification report, diff, criteria, exact commands, exit codes, and missing checks.
- **Risks and unknowns:** unverified criteria, environment limits, and uncertainty.
- **Alternatives:** fix the environment, revise the change, waive a named criterion, or stop.
- **Default:** no answer leaves the report partial or blocked and stops.
- **Answer:** `provide <runtime or access>`, `revise <change>`, `waive <criterion and reason>`, or `stop`.

Keep it to one screen and link full artifacts. Never ask only "approve?" without this context.

## Follow-up candidates

When verification notices unrelated cleanup or an out-of-scope follow-up worth remembering, include a `## Follow-up candidates` section in the human-facing handoff with one line per candidate:

- Title: <single-line title> | Source: <single-line source>

Do not write `IDEAS.md` during a gated run. Do not add fields to `ReportSchema` version 1. The candidate is ready for a separate `ideas add --title "<title>" --source "<source>"` capture after the run, never during it. Preserve the no-edit and clean-tree rules above.

## Unattended runs

Never ask questions. Run every available required check, record assumptions and unverified items, and write the report. If the environment, change, criteria, or required checks prevent verification, write the blocked or partial report naming the exact gap and do not mark pass. On a clean pass, hand off to `review-change`; on failure, hand off to `implement-ticket`. Do not edit code, commit, push, post comments, or merge.

## Handoff

Report the report path, exact commands and outcomes, verified commit SHA, each acceptance criterion as pass, fail, or not_run, failure details, and any missing evidence. On `pass`, hand off a fresh `review-change` run the diff, ticket, spec, plan, and verification report path. On `fail`, hand off to `implement-ticket` with the failed checks and criteria. On `partial` or `blocked`, stop for a human decision. Do not review code quality or merge.

## Done when

- Every required repository check ran with its command, exit code, and outcome recorded, or a blocker names why it could not run.
- A PR or local branch was verified on a clean checkout with its full commit SHA recorded in `head-match`, or the run stopped blocked on missing checkout, dirty tree, or HEAD mismatch.
- Every acceptance criterion maps to evidence or an explicit `not_run` note.
- The verification report exists and follows the report contract.
- No code, test, doc, branch, commit, tracker, or configuration state changed.
