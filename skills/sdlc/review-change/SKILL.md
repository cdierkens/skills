---
name: review-change
description: Run four default fresh-context review lenses against a change and hand their findings to a judge that sets severity from confidence and impact. Returns evidence-backed findings and one verdict. Use before validation and release. Not for implementing fixes, changing the spec, or merging.
---

# Review the change across lenses

Review a diff, branch, or pull request against its ticket, plan, and spec. Run the default review lenses in fresh contexts, then have a judge adjudicate their findings into one review record with a verdict and confidence. Do not edit code, create branches, push, post PR comments, approve, or merge. Ticket record updates and local commits containing only the review report required below are allowed and required.

## Context budget

- Run each cycle in a fresh context from a compact context packet, never the producer session transcript or defense.
- The packet carries only the ticket and acceptance-criteria excerpt, artifact paths and sections, changed files and diff hunks, prior report findings, and the exact repo files or line ranges needed for the checks. Keep it under about 25k tokens (roughly 100 KB) and use the harness temp directory when it needs a file.
- Never include chat history, full repo listings, generated, vendor, or dependency trees, or pasted report bodies. Read only what the packet lists. Do not run broad repo searches, walk directories, or spawn subagents.
- If a check needs evidence outside the packet, record `not_run` or missing evidence with the exact path and line range needed instead of exploring.
- End with a compact `Next session` handoff block and stop.

## Human decision overview

For a review escalation, **What it does** is the review verdict, accepted findings, and fix direction, and **Check** is the lenses run, judge rejections, and confidence coverage.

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

Stage labels mirror the stage record; the stage record is authoritative state. At stage review the record mirrors `stage:review`. Starting from stage implement run forward `pnpm dev sdlc record --ticket <n> --stage review` requiring the implement gate pass or waiver. Use `pnpm dev sdlc status --ticket <n> --json` to read state and worktree fields instead of a `## Worktree` section, and never read or write `## Worktree`. Keep the readable review record overview, verdict, confidence, and report link on the ticket. Use `pnpm dev sdlc record --ticket <n> --blocked "<reason>"` when escalating and `--clear-blocked` once resolved. Do not write code, specs, or unrelated tracker state.

Allow a local commit containing only this report: `docs/reports/review-change-<subject-slug>-round-<n>.report.json`. Keep bans on code edits, branches, push, PR comments, approval, and merge.

## Resolve the change

Read worktree and state through `pnpm dev sdlc status --ticket <n> --json` and verify the current checkout matches the recorded worktree and branch before review. On a missing, malformed, stale, or wrong record, stop blocked with remediation to enter the recorded worktree or fix the stage record. Never read or write a `## Worktree` section.

- A pull request: read metadata, diff, linked issues, and checks through `docs/agents/issue-tracker.md`. If tracker config is missing, stop and point to `setup-repo`.
- A branch or commit: require a clean working tree using `git status --porcelain --untracked-files=all`, ignoring only exact `docs/reports/*.report.json` paths. Record the reviewed full 40-character commit SHA. Block on dirty tree or HEAD mismatch.
- Supplied files or diff text: review exactly that artifact and record the commit as unavailable.

Read the ticket, plan, approved spec, repository `AGENTS.md`, full files around changed lines when available, and plan and spec checker reports. Require the plan and spec checker reports to be `pass` with recommendation `proceed`, confidence at or above the repo threshold (default 80), and no missing audits; stop blocked if either is missing, failing, low confidence, or missing audits. Do not accept the implementer's self-justification as evidence. If required auxiliary context is missing, record the gap and lower confidence or block.

## Review lenses

Build one compact context packet for the review cycle: the diff hunks, ticket and acceptance-criteria excerpt, plan and spec excerpts, checker report paths, prior findings, and the exact files or line ranges each lens needs. Give every lens the same packet, never the implementer transcript or a full repo listing. Each lens runs in a fresh context without the implementer's defense. Each lens returns findings with location, concrete trigger, consequence, fix direction, evidence, and confidence. A lens returns only supported defects, never style preferences or hypotheticals.

Run these four lenses by default:

1. **Behavior and plan conformance.** Does the change meet every acceptance criterion and stay inside the plan and spec? Look for missing behavior, scope drift, wrong defaults, broken callers, and mismatched behavior paths.
2. **Architecture and maintainability.** Check boundaries, coupling, contracts, shared state, duplication with concrete cost, and whether the change fits existing patterns.
3. **Tests and edge cases.** Check meaningful assertions, failure paths, boundary cases, tests that would catch a regression, and tests that pass for the wrong reason.
4. **Security and data safety.** Check input handling, permissions, secrets, unsafe side effects, data integrity, migrations, and concurrency.

Add a risk-specific lens when the change touches a special surface such as payments, auth, public APIs, or cross-repo contracts. Record which lenses ran. On a review rerun after a fix, run only the lenses whose findings were fixed or whose surface changed, plus the judge, and record every skipped lens and reason in `lenses-run`. The initial review runs every applicable default lens.

## Judge the findings

A judge, separate from the lens authors, receives the context packet, diff, plan and spec excerpts, and every lens report path. It does not receive the producer transcript and does not crawl the repo beyond the packet. It:

1. Merges duplicates and rejects weak or unsupported findings, recording a one-line reason for each rejection.
2. Scores each surviving finding on **confidence that it is real** and **impact if true**.
3. Assigns final severity and disposition from confidence and impact. Severity must use the report schema values `low`, `medium`, `high`, or `critical`. Disposition names what to do with the finding:
   - High confidence and high impact: severity `high` or `critical`, disposition `block`. The review cannot pass.
   - High confidence and lower impact: severity `medium` or `low`, disposition `fix`.
   - Low confidence and high impact: disposition `escalate` for more audit, never drop.
   - Low confidence and low impact: severity `low`, disposition `advisory`, does not block a pass.
4. Returns one review verdict, overall confidence, the findings with severity and disposition, the rejected findings with reasons, and the lenses and checks run.

Lenses propose confidence; the judge sets final severity and disposition. Never drop a high-impact finding because confidence is low. A pass requires every required lens evaluated, no `block` or `escalate` disposition, no missing audits, and overall confidence at or above the repo threshold (default 80). `block` within approved plan behavior routes through the spec fix loop; `block` on behavior or scope change routes to `write-plan` and the human; critical findings require human review.

## Route findings and loop

Hand one review record back to the caller and write the report. Capture the reviewed full 40-character commit SHA before the report commit; `head-match` check evidence contains that reviewed SHA. Only when the report meets gate pass criteria (outcome pass, recommendation proceed, confidence at or above 80, zero missing audits, every check pass) commit the review report as an evidence-only local commit and record:

```bash
pnpm dev sdlc record --ticket <n> --stage review --review-report docs/reports/review-change-<subject-slug>-round-<n>.report.json --head <reviewed-sha>
```

On a non-pass report (revise, partial, fail, blocked, or findings): commit the review report as an evidence-only local commit like a passing report, do not call `record --stage review --review-report` because record rejects non-pass evidence, update the readable ticket gate record with the report link, and hand revise findings to `write-spec` which records the backward transition `pnpm dev sdlc record --ticket <n> --stage spec --reason "<review finding route>"`; for blocked or low confidence stop with the human decision overview and record `pnpm dev sdlc record --ticket <n> --blocked "<reason>"` without changing stage or evidence.

- `pass` with adequate confidence (at or above the repo threshold, default 80) hands off to `verify-change`.
- `revise` with accepted findings routes to `write-spec` with the finding ids. The spec updates the change plan and test cases, then `implement-ticket` applies the fix and a fresh multi-lens review runs in new sessions from compact handoffs. The fix and rerun cycles do not continue in this session. A finding that changes behavior or scope routes to `write-plan` and the human instead.
- `blocked`, low confidence, missing audits, or the fix cap escalate to the human.
- Fix-and-check rounds are capped at 3. On the third failed round, write `outcome: "fail"`, `recommendation: "escalate"`, `humanReview.required: true`, and reason `"fix-loop-cap"`.

Multi-lens review with the judge is the diff-boundary adversarial check. Do not add a separate single-checker pass.

## Report

Write `docs/reports/review-change-<subject-slug>-round-<n>.report.json` as a `ReportSchema` version 1 JSON object. Round `n` starts at one more than the highest existing round for this subject and never overwrites an earlier round. Include:

- `schemaVersion`: `1`
- `skill`: `"review-change"`
- `skillVersion`: skill git SHA or content hash
- `subject`: PR reference, branch, or artifact name (the report subject remains its branch or PR subject)
- `outcome`: `pass`, `fail`, `partial`, or `blocked`
- `recommendation`: `proceed`, `revise`, or `escalate`
- `checks`: `head-match`, `lenses-run`, `judge`, `judge-rejections` naming each rejected finding with location, reason, and evidence, and one check per required review concern, each with `id`, `status`, and `evidence`
- `findings`: judge-adjudicated accepted findings, each with `id`, `severity` (`low`, `medium`, `high`, or `critical`), `summary` carrying the disposition and fix direction, `evidence`, and optional `location`
- `assumptions`: `{ text, impact, validation? }`
- `openQuestions`: string array
- `uncertainty`: `{ level, basis, calibration, probability? }` with uncalibrated state unless documented calibration exists for this exact skill version, model, and harness and basis naming the evidence tested, residual risks, every missing audit, and what would raise confidence in `basis`; include `probability` only when `calibrated`
- `humanReview`: `{ required, reasons }`
- `metrics`: include `review.round`, `review.lenses`, `review.findings_reported`, `review.findings_accepted`, `review.findings_rejected`, `review.confidence`, `review.audits_missing`, and `review.escalations`

Map a clean passing review to `outcome: "pass"` and `recommendation: "proceed"`; findings that need a fix to `partial` or `fail` with `revise`; blocked, low confidence, missing audits, or cap to `escalate`. Set `humanReview.required` true for critical findings, low confidence, missing audits, blocked review, cap, or unresolved questions. When a human decision is needed, lead with a human decision overview using the Human decision overview section.

## Unattended runs

Never ask questions. Run every available lens and the judge, record missing evidence and lowered confidence, and write the review report. Block when the diff is unavailable, the checkout is dirty or mismatched, or required evidence cannot be obtained. Never edit code or post PR comments; local commits containing only the review report and required ticket record updates still apply.

## Follow-up candidates

When review finds unrelated cleanup or an out-of-scope follow-up worth remembering, include a `## Follow-up candidates` section in the human-facing handoff with one line per candidate:

- Title: <single-line title> | Source: <single-line source>

Do not write `IDEAS.md` during a gated run. Do not add fields to `ReportSchema` version 1. The candidate is ready for a separate `ideas add --title "<title>" --source "<source>"` capture after the run, never during it.

## Handoff

Report the review report path and round, verdict, confidence, reviewed full commit SHA, tested evidence, residual risks, missing audits, what would raise confidence, lenses run, accepted findings with severity and fix direction, rejected findings with reasons, ticket record updates, and next stage. Hand `pass` to `verify-change`. Hand `revise` findings to `write-spec` which records `--stage spec --reason`; then `implement-ticket`, then a fresh review. Escalate blocked, low confidence, missing audits, or cap to the human and record `--blocked`. Do not merge or deploy.

## Done when

- The human decision overview passed the stop test, including the read-depth line.
- The stage record was updated through `pnpm dev sdlc record` (or `--blocked` on escalation) with stage, review record overview, verdict, confidence, heads, and report link.
- Every required lens plus any risk-specific lens ran in fresh context from the compact context packet, and any skipped lens has a recorded reason.
- The judge deduped findings, recorded rejected findings with reasons, assigned final severity from confidence and impact, and returned one verdict and confidence.
- The review report exists at its next round path and follows the report contract; any local commit contains only that report file.
- No code, git state, or unrelated tracker state changed.
