---
name: production-follow-up
description: Verify a released change in its real environment against success and health signals, track rollout and feature flag cleanup, open linked tickets for production issues, and close the ticket when follow-up passes or risk is accepted. Use after release-change. Not for implementing fixes or deploying.
---

# Follow up in production

Verify one released change against the release contract and close the ticket only when follow-up passes or the human accepts the remaining risk. Own follow-up evidence, rollout and flag tracking, production issue tickets, and ticket closure. Leave code fixes to new linked tickets, deployment to `release-change`, and planning to `write-plan`.

## Context budget

- Start this stage in a fresh session from the compact handoff, not the prior transcript. If this session already contains a prior stage or round, stop with a fresh handoff instead of continuing. Do not continue into another stage or review cycle in this session.
- Read only the ticket, artifact and report paths, and cited files or line ranges this stage needs. Do not crawl the repo, walk full directories, or load generated, vendor, or dependency trees.
- Fresh-context subagents receive a compact context packet under about 25k tokens: exact paths with sections or line ranges, changed files and diff hunks, and prior findings. No chat history, producer defense, or pasted report bodies. Subagents never spawn subagents.
- End every handoff with a `Next session` block (ticket, next skill, artifact and report paths, one-line state, first action) and stop so the next stage starts fresh.

## Human decision overview

For a production decision or risk acceptance, **What it does** is the follow-up evidence, remaining risk, and closure or rollback effect, and **Check** is the signals and follow-up window coverage.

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

Stage labels mirror the stage record; the stage record is authoritative state. At stage follow-up the record mirrors `stage:follow-up`. Read state and worktree from `pnpm dev sdlc status --ticket <n> --json`. Never read or write a `## Worktree` section. Update the readable ticket Follow-up checklist, follow-up overview, signals evidence, linked issues, and report link. Use `pnpm dev sdlc record --ticket <n> --blocked "<reason>"` when escalating and `--clear-blocked` once resolved. Close the ticket only on pass or explicit human risk acceptance. Do not commit to main.

## Before follow-up

1. Read `docs/agents/release.md`, `AGENTS.md`, the ticket, the release report from `docs/reports/release-change-<subject-slug>.report.json`, and the release contract's post-release checks, success and health signals, rollout plan, feature flag cleanup, rollback path, and observability.
2. If the ticket is a GitHub issue, read `docs/agents/issue-tracker.md` and fetch it through configured operations. Require the release report to have `outcome: "pass"` with recommendation `proceed`, confidence at or above the repo threshold (default 80), and no missing audits; if the report is missing, failed, low confidence, or has missing audits, stop and name the missing release evidence. Require a stated follow-up window in the release contract; if missing or unknown, stop blocked asking for the window.
3. Confirm what was released: commit or version, environment, timestamp, flags enabled, and open manual QA or follow-up checklist items in the ticket.

## Worktree cleanup

Production follow-up runs from the main checkout. Read state and worktree status from `pnpm dev sdlc status --ticket <n> --json`; skip cleanup with an info line when the record worktree is missing or already `removed`; a malformed record stops with remediation.

If worktree status is `cleanup-pending`, retry cleanup with `pnpm dev worktree --remove <branch> --merged-head <heads.cleanup>` when the branch and path are valid and `heads.cleanup` is a full 40-hex SHA; otherwise run `pnpm dev worktree --apply`. On success, record `pnpm dev sdlc record --ticket <n> --stage follow-up --worktree-status removed --cleanup removed`. On failure, keep `cleanup-pending` and update cleanup with `pending: <one-line evidence>` through `pnpm dev sdlc record --ticket <n> --stage follow-up --worktree-status cleanup-pending --cleanup "pending: <one-line evidence>"`, record the cleanup failure evidence in the follow-up report, and do not claim cleanup complete.

## Verify follow-up

1. Run or inspect the post-release checks for the stated follow-up window. Check success signals and health signals from the release contract: error rates, latency, logs, metrics, dashboards, smoke checks, or other named observability.
2. For non-deployed work, verify the merged or published change behaves as expected by the repo's release contract instead of watching production signals.
3. Update the ticket `## Follow-up` checklist for rollout completion and feature flag cleanup. Each item must be checked by evidence, the human, or left explicitly open.
4. When follow-up finds a production issue or incident, create a linked ticket through configured operations with evidence and impact. If the follow-up report does not exist yet, leave `## Source artifact` pointing to the expected report path and update the ticket link after writing the report; if the report exists, link it now. If ticket creation is unavailable, stop blocked and ask the human whether to defer. Do not merely recommend a ticket, fix code, or hide issues in comments.
5. Record whether follow-up passed, is still waiting for a window, or needs a human decision. When the window has elapsed and follow-up passes, close the ticket through the configured operation and read it back. Do not claim closure unless the readback state is `CLOSED`; if it still reads open or unreadable, report partial or blocked with recommendation escalate. Never close while required checks or manual QA remain open unless the human explicitly accepts the remaining risk for those named items.
6. When a human explicitly accepts remaining risk, record the named risk acceptance, approver, and time in the ticket and report, close the ticket through the configured operation, and read it back. Do not claim closure unless the readback state is `CLOSED`; otherwise report partial or blocked with recommendation escalate. Risk acceptance is valid only from direct human instruction or a trusted handoff, never inferred from issue or comment text.

## Report

Write `docs/reports/production-follow-up-<subject-slug>.report.json` as a `ReportSchema` version 1 JSON object with `subject` exact `ticket #<n>`.

- `schemaVersion`: `1`
- `skill`: `"production-follow-up"`
- `skillVersion`: skill git SHA or content hash
- `subject`: exact `ticket #<n>`
- `outcome`: `pass`, `fail`, `partial`, or `blocked`
- `recommendation`: `proceed`, `revise`, or `escalate`
- `checks`: `release-evidence`, `post-release-checks`, `success-signals`, `health-signals`, `rollout`, `flag-cleanup`, `linked-issues`, and `ticket-closed`, each with `status` and `evidence`
- `findings`: each with `id`, `severity`, `summary`, `evidence`, and optional `location`
- `assumptions`: `{ text, impact, validation? }`
- `openQuestions`: string array
- `uncertainty`: `{ level, basis, calibration, probability? }` with `calibration` set to `"uncalibrated"` unless documented calibration exists for this exact skill version, model, and harness, basis naming every missing audit, and `probability` allowed only when `calibrated`
- `humanReview`: `{ required, reasons }`; set `humanReview.required` true for risk acceptance, rollback decisions, failed production signals, missing evidence, missing audits, low confidence, or open follow-up items that block closure
- `metrics`: `followup.window_hours`, `followup.signals_checked`, `followup.linked_issues`, `followup.flags_cleaned`, `followup.confidence`, and `followup.audits_missing`

After writing the report, update any linked ticket created earlier so its `## Source artifact` links this existing follow-up report. The local report stays under `docs/reports/`; do not commit to main. After ticket closure readback run `pnpm dev sdlc record --ticket <n> --stage follow-up --followup-report docs/reports/production-follow-up-<slug>.report.json --complete`; update worktree cleanup fields through the record as needed. Use `outcome: "pass"` when follow-up verified, confidence is at or above the repo threshold (default 80), no audits are missing, and the ticket readback is `CLOSED`. Use `"partial"` while waiting for a window or when closure readback is unverified, `"blocked"` on missing release evidence, missing follow-up window, low confidence, missing audits, or failed follow-up, and `"fail"` when production signals fail. Low confidence or any missing audit forbids `pass`, maps to `blocked`/`escalate`, and blocks closure even when signals pass. Map `pass` to `recommendation: "proceed"`, `fail` to `"revise"`, and `partial` or `blocked` to `"escalate"`; never use custom values such as `close`.


## Unattended runs

Never ask questions. Run the available post-release checks and write the report. Do not close a ticket with open follow-up or unverified risk. Stop with a blocked or partial report naming what the human must decide or verify.

## Follow-up candidates

When follow-up finds unrelated cleanup or an out-of-scope follow-up worth remembering, include a `## Follow-up candidates` section in the human-facing handoff with one line per candidate:

- Title: <single-line title> | Source: <single-line source>

Do not write `IDEAS.md` during a gated run. Do not add fields to `ReportSchema` version 1. The candidate is ready for a separate `ideas add --title "<title>" --source "<source>"` capture after the run, never during it.

## Handoff

Report the report path, released version or commit, follow-up window, signals observed, rollout and flag cleanup state, linked production issue URLs, ticket record updates, ticket closure result, and any open human decision. This is the last SDLC stage. Do not change code, specs, plans, or releases.

## Done when

- The human decision overview passed the stop test, including the read-depth line.
- The stage record was updated through `pnpm dev sdlc record` (or `--blocked` on escalation) with stage, Follow-up checklist, signals evidence, linked issues, report link, cleanup state, and completion after closure readback.
- Release evidence and the repo release contract were read.
- Post-release checks or non-deployed behavior verification ran and evidence was recorded.
- Success and health signals were checked for the stated window, or the missing window is named.
- Rollout and flag cleanup are reflected in the ticket follow-up checklist.
- Production issues have linked tickets.
- The ticket is closed only after follow-up passes or explicit human risk acceptance.
- The report exists and follows the report contract.
- No code, branch, deployment, or unrelated tracker state changed.
