---
name: verify-change
description: Run deterministic repository checks against a change and map each acceptance criterion to pass, fail, or not_run evidence. Use after implement-ticket and before review-change. Not for code review, fixing failures, or merging.
---

# Verify a change

Run the repository checks for one change and map each acceptance criterion to concrete evidence. Own verification evidence and the verification report. Leave fixes to `implement-ticket`, quality judgment to `review-change`, and integration to `integrate-change`.

## Before running

1. Read `AGENTS.md`, package scripts, repo verification docs, the linked spec, the linked plan slice when present, and the ticket acceptance criteria. If the ticket is a GitHub issue, read `docs/agents/issue-tracker.md` and fetch it through the configured read-only operations; if config is missing, stop and point to `setup-repo` unless pasted ticket criteria are supplied.
2. Resolve the change: a PR reference through configured read-only PR operations (metadata including `headRefOid`, diff, checks) plus the local checkout when available, a local branch diff against the default branch, or supplied diff/files. If the core change or acceptance criteria cannot be retrieved, write a blocked report naming what is missing. Do not invent criteria or evidence. When a local checkout is used for a PR, run `git rev-parse HEAD` and require it equals the PR `headRefOid`; if they differ, stop with a blocked report, mark `head-match` failed, and name both SHAs. Record the verified full 40-character commit SHA as `head-match` evidence; when no local checkout is used for a PR, use PR `headRefOid`; for a local branch, use local HEAD.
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
- `checks`: array of `{ "id": string, "status": "pass" | "fail" | "not_run", "evidence"?: string }`, with one entry per required command (`command-<name>`), acceptance criterion (`criterion-<n>`), and a `head-match` entry whose `evidence` is the exact full 40-character verified commit SHA
- `findings`: array of `{ "id": string, "severity": "low" | "medium" | "high" | "critical", "summary": string, "evidence": string, "location"?: string }`
- `assumptions`: array of `{ "text": string, "impact": "low" | "medium" | "high", "validation"?: string }`
- `openQuestions`: string array
- `uncertainty`: `{ "level": "low" | "medium" | "high", "basis": string, "calibration": "uncalibrated" | "calibrated", "probability"?: number }` where `probability` is `0` to `1`
- `humanReview`: `{ "required": boolean, "reasons": string[] }`
- `metrics`: object mapping namespaced strings to numbers, including `verify.checks_run`, `verify.checks_failed`, `verify.criteria_total`, and `verify.criteria_verified`

Set `uncertainty.calibration` to `"uncalibrated"` unless documented calibration records exist for this exact skill version, model, and harness; if calibrated, cite those records in `uncertainty.basis`. `probability` is allowed only when calibrated. When a blocking open question exists, include it in `openQuestions` and set `humanReview.required` to true with reason `"blocking-open-question"`.

Use `outcome: "pass"` when every required check ran and passed and every criterion has passing evidence, `"fail"` when any required check or criterion fails with evidence, `"partial"` when no failure is observed but a non-environment gap leaves a criterion `not_run` (for example manual-only QA), and `"blocked"` when the environment, change, ticket criteria, required checks, or HEAD match cannot be accessed or established; an environment preventing a required check is always `blocked`. Map `pass` to `recommendation: "proceed"`, `fail` to `"revise"`, and `partial` or `blocked` to `"escalate"`. Set `humanReview.required` to true for any failed required check or criterion, partial or blocked verification, missing evidence, high uncertainty, or high or critical findings, with the reasons listed.

## Unattended runs

Never ask questions. Run every available required check, record assumptions and unverified items, and write the report. If the environment, change, criteria, or required checks prevent verification, write the blocked or partial report naming the exact gap and do not mark pass. On a clean pass, hand off to `review-change`; on failure, hand off to `implement-ticket`. Do not edit code, commit, push, post comments, or merge.

## Handoff

Report the report path, exact commands and outcomes, verified commit SHA, each acceptance criterion as pass, fail, or not_run, failure details, and any missing evidence. On `pass`, hand off a fresh `review-change` run the diff, ticket, spec, plan, and verification report path. On `fail`, hand off to `implement-ticket` with the failed checks and criteria. On `partial` or `blocked`, stop for a human decision. Do not review code quality or merge.

## Done when

- Every required repository check ran with its command, exit code, and outcome recorded, or a blocker names why it could not run.
- Every acceptance criterion maps to evidence or an explicit `not_run` note.
- The verification report exists and follows the report contract.
- No code, test, doc, branch, commit, tracker, or configuration state changed.
