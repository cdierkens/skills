---
name: verify-change
description: Validate the built result against the plan acceptance criteria through repository checks, acceptance and end-to-end tests, migration dry runs, and manual QA asks. Use after multi-lens review passes and before release. Not for code review, fixing failures, or deploying.
---

# Validate the built result

Observe the built result against the plan's acceptance criteria and verification commands. Own validation evidence and manual QA tracking. Leave fixes to `implement-ticket`, diff review to `review-change`, and release to `release-change`.

## Context budget

- Start this stage in a fresh session from the compact handoff, not the prior transcript. If this session already contains a prior stage or round, stop with a fresh handoff instead of continuing. Do not continue into another stage or review cycle in this session.
- Read only the ticket, artifact and report paths, and cited files or line ranges this stage needs. Do not crawl the repo, walk full directories, or load generated, vendor, or dependency trees.
- Fresh-context subagents receive a compact context packet under about 25k tokens: exact paths with sections or line ranges, changed files and diff hunks, and prior findings. No chat history, producer defense, or pasted report bodies. Subagents never spawn subagents.
- End every handoff with a `Next session` block (ticket, next skill, artifact and report paths, one-line state, first action) and stop so the next stage starts fresh.

## Human decision overview

For manual QA or a validation gap, **What it does** is the validation evidence, failed or unrun criteria, and manual QA steps, and **Check** is the commands and criteria coverage.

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

## Ticket and stage record

Stage labels mirror the stage record; the stage record is authoritative state. At stage validate the record mirrors `stage:validate`. Starting from stage review run forward `pnpm dev sdlc record --ticket <n> --stage validate` requiring the review gate pass or waiver. Use `pnpm dev sdlc status --ticket <n> --json` to read state and worktree fields instead of a `## Worktree` section, and never read or write `## Worktree`. Update the readable ticket Manual QA checklist, validation overview, verdict, confidence, and report link. Use `pnpm dev sdlc record --ticket <n> --blocked "<reason>"` when escalating and `--clear-blocked` once resolved. Do not write code, plans, specs, or unrelated tracker state.

Allow a local commit containing only `docs/reports/verify-change-<subject-slug>.report.json`; keep code, docs, branch, push, and merge bans.

## Before running

Read worktree and state through `pnpm dev sdlc status --ticket <n> --json` and verify the current checkout matches the recorded worktree and branch before validation. On a missing, malformed, stale, or wrong record, stop blocked with remediation to enter the recorded worktree or fix the stage record. Never read or write a `## Worktree` section.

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

Write `docs/reports/verify-change-<subject-slug>.report.json` as a `ReportSchema` version 1 JSON object with `subject` exact `ticket #<n>`.

- `schemaVersion`: `1`
- `skill`: `"verify-change"`
- `skillVersion`: skill git SHA or content hash
- `subject`: exact `ticket #<n>`
- `outcome`: `pass`, `fail`, `partial`, or `blocked`
- `recommendation`: `proceed`, `revise`, or `escalate`
- `checks`: `head-match`, one `command-<name>` per required command, one `criterion-<n>` per acceptance criterion, and `manual-qa`, each with `status` and `evidence`
- `findings`: each with `id`, `severity`, `summary`, `evidence`, and optional `location`
- `assumptions`: `{ text, impact, validation? }`
- `openQuestions`: string array
- `uncertainty`: `{ level, basis, calibration, probability? }` with `calibration` set to `"uncalibrated"` unless documented calibration exists for this exact skill version, model, and harness, basis naming every missing audit, and `probability` allowed only when `calibrated`
- `humanReview`: `{ required, reasons }`; set `humanReview.required` true for failed checks, manual QA, partial or blocked validation, missing evidence, missing audits, low confidence, or high or critical findings
- `metrics`: `verify.checks_run`, `verify.checks_failed`, `verify.criteria_total`, `verify.criteria_verified`, `verify.manual_qa_required`, `verify.confidence`, and `verify.audits_missing`

`head-match` evidence contains the validated full commit SHA captured before the report commit. The verify report `manual-qa` check and `outcome: "pass"` are the authoritative gate source; the ticket `## Manual QA` checklist stays human-facing and is not machine-parsed. `verify.manual_qa_required` may be greater than zero because it counts completed required steps.

Only when the report meets gate pass criteria (outcome pass, recommendation proceed, confidence at or above 80, zero missing audits, every check pass, manual-qa pass) commit the verify report as an evidence-only local commit and record:

```bash
pnpm dev sdlc record --ticket <n> --stage validate --verify-report docs/reports/verify-change-<subject-slug>.report.json --head <validated-sha>
```

On a non-pass report: commit the verify report as an evidence-only local commit, do not call `record --stage validate --verify-report`, update the readable ticket gate record with the report link, and route validation failure to `implement-ticket` which records the backward transition `pnpm dev sdlc record --ticket <n> --stage implement --reason "<validation failure route>"`; for manual QA, blocked, or low confidence stop with the human decision overview and record `pnpm dev sdlc record --ticket <n> --blocked "<reason>"` without changing stage or evidence. Use `outcome: "pass"` when all required checks and criteria pass and no manual QA remains, `"fail"` when any check or criterion fails, `"partial"` when no failure is observed but manual QA or a non-environment criterion remains not_run, and `"blocked"` when the change, checkout, review pass, or required evidence cannot be established. Map pass to `proceed`, fail to `revise`, and partial or blocked to `escalate`. Name every missing audit in `uncertainty.basis` and escalate whenever an audit is missing, even when observed checks pass.


## Gate overview

When validation needs a human decision, manual QA, or a missing runtime, access, or waiver, lead with a human decision overview using the Human decision overview section.

## Unattended runs

Never ask questions. Run every available check, record missing environments and unverified criteria, and write the report. Do not claim manual QA passed. Required ticket record updates still apply. On pass with no manual QA required, hand off to `release-change`; on failure, hand off to `implement-ticket`; on partial or blocked, stop and write the blocked or partial report.

## Follow-up candidates

When validation finds unrelated cleanup or an out-of-scope follow-up worth remembering, include a `## Follow-up candidates` section in the human-facing handoff with one line per candidate:

- Title: <single-line title> | Source: <single-line source>

Do not write `IDEAS.md` during a gated run. Do not add fields to `ReportSchema` version 1. The candidate is ready for a separate `ideas add --title "<title>" --source "<source>"` capture after the run, never during it.

## Handoff

Report the report path, exact commands and outcomes, validated full commit SHA, each criterion result, manual QA asks recorded in the ticket, confidence, missing evidence, and ticket record updates. On pass, hand off to `release-change` with the ticket, plan, spec, review report, validation report, and manual QA state. On failure, hand off to `implement-ticket` with the backward `--reason` route. Never merge or release.

## Done when

- The human decision overview passed the stop test, including the read-depth line.
- The stage record was updated through `pnpm dev sdlc record` (or `--blocked` on escalation) with stage, Manual QA checklist, validation overview, verdict, confidence, heads, and report link.
- The change passed multi-lens review with adequate confidence.
- Every required command ran with command, exit code, and outcome recorded, or a blocker names why it could not run.
- Every acceptance criterion maps to evidence or an explicit not_run note.
- Required manual QA steps are in the ticket checklist and any unresolved ask is escalated.
- The validation report exists and follows the report contract.
- No code, tests, docs, config, branch, or unrelated tracker state changed; only the verify report file may be committed locally.
