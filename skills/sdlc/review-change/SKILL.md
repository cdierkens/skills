---
name: review-change
description: Run four default fresh-context review lenses against a change and hand their findings to a judge that sets severity from confidence and impact. Returns evidence-backed findings and one verdict. Use before validation and release. Not for implementing fixes, changing the spec, or merging.
---

# Review the change across lenses

Review a diff, branch, or pull request against its ticket, plan, and spec. Run the default review lenses in fresh contexts, then have a judge adjudicate their findings into one review record with a verdict and confidence. Do not edit code, create branches, commit, push, post comments, approve, or merge.

## Resolve the change

- A pull request: read metadata, diff, linked issues, and checks through `docs/agents/issue-tracker.md`. If tracker config is missing, stop and point to `setup-repo`.
- A branch or commit: require a clean working tree using `git status --porcelain --untracked-files=all`, ignoring only exact `docs/reports/*.report.json` paths. Record the reviewed full 40-character commit SHA. Block on dirty tree or HEAD mismatch.
- Supplied files or diff text: review exactly that artifact and record the commit as unavailable.

Read the ticket, plan, approved spec, repository `AGENTS.md`, full files around changed lines when available, and checker reports. Do not accept the implementer's self-justification as evidence. If required auxiliary context is missing, record the gap and lower confidence or block.

## Review lenses

Each lens runs in a fresh context without the implementer's defense. Give each lens the diff, ticket, plan, spec, checker reports, and repo access. Each lens returns findings with location, concrete trigger, consequence, fix direction, evidence, and confidence. A lens returns only supported defects, never style preferences or hypotheticals.

Run these four lenses by default:

1. **Behavior and plan conformance.** Does the change meet every acceptance criterion and stay inside the plan and spec? Look for missing behavior, scope drift, wrong defaults, broken callers, and mismatched behavior paths.
2. **Architecture and maintainability.** Check boundaries, coupling, contracts, shared state, duplication with concrete cost, and whether the change fits existing patterns.
3. **Tests and edge cases.** Check meaningful assertions, failure paths, boundary cases, tests that would catch a regression, and tests that pass for the wrong reason.
4. **Security and data safety.** Check input handling, permissions, secrets, unsafe side effects, data integrity, migrations, and concurrency.

Add a risk-specific lens when the change touches a special surface such as payments, auth, public APIs, or cross-repo contracts. Record which lenses ran.

## Judge the findings

A judge, separate from the lens authors, receives the diff, plan, spec, and every lens report. It:

1. Merges duplicates and rejects weak or unsupported findings, recording a one-line reason for each rejection.
2. Scores each surviving finding on **confidence that it is real** and **impact if true**.
3. Assigns final severity from confidence and impact:
   - High confidence and high impact: block.
   - High confidence and lower impact: fix.
   - Low confidence and high impact: do not drop; escalate for more audit.
   - Low confidence and low impact: advisory.
4. Returns one review verdict, overall confidence, the findings with severity, and the lenses and checks run.

Lenses propose confidence; the judge sets final severity. Never drop a high-impact finding because confidence is low.

## Route findings and loop

Hand one review record back to the caller and write the report.

- `pass` with adequate confidence hands off to `verify-change`.
- `revise` with accepted findings routes to `write-spec` with the finding ids. The spec updates the change plan and test cases, then `implement-ticket` applies the fix and a fresh multi-lens review runs. A finding that changes behavior or scope routes to `write-plan` and the human instead.
- `blocked`, low confidence, missing audits, or the fix cap escalate to the human.
- Fix-and-check rounds are capped at 3. On the third failed round, write `outcome: "fail"`, `recommendation: "escalate"`, `humanReview.required: true`, and reason `"fix-loop-cap"`.

Multi-lens review with the judge is the diff-boundary adversarial check. Do not add a separate single-checker pass.

## Report

Write `docs/reports/review-change-<subject-slug>-round-<n>.report.json` as a `ReportSchema` version 1 JSON object. Round `n` starts at one more than the highest existing round for this subject and never overwrites an earlier round. Include:

- `skill`: `"review-change"`
- `subject`: PR reference, branch, or artifact name
- `outcome`: `pass`, `fail`, `partial`, or `blocked`
- `recommendation`: `proceed`, `revise`, or `escalate`
- `checks`: `head-match`, `lenses-run`, `judge`, and one check per required review concern, with evidence
- `findings`: judge-adjudicated findings with final severity, evidence, and location
- `assumptions`, `openQuestions`, `uncertainty`, and `humanReview`
- `metrics`: include `review.round`, `review.lenses`, `review.findings_reported`, `review.findings_accepted`, `review.findings_rejected`, `review.confidence`, and `review.escalations`

Map a clean passing review to `outcome: "pass"` and `recommendation: "proceed"`; findings that need a fix to `partial` or `fail` with `revise`; blocked, low confidence, missing audits, or cap to `escalate`. Set `humanReview.required` true for high or critical blocking findings, low confidence, missing audits, blocked review, cap, or unresolved questions. When a human decision is needed, lead with a decision overview:

- **The choice:** what the review found and what decision is requested.
- **Recommendation:** fix named findings, request more audit, accept risk, or stop, and why.
- **Options:** fix, dispute with evidence, audit further, accept documented risk, or stop.
- **Consequences:** what happens next and what changes with no answer.
- **Links:** diff, review record, lens reports, and checker evidence.

Keep it to one screen in plain language, no report fields or gate jargon.

## Unattended runs

Never ask questions. Run every available lens and the judge, record missing evidence and lowered confidence, and write the review report. Block when the diff is unavailable, the checkout is dirty or mismatched, or required evidence cannot be obtained. Never edit code or post comments.

## Follow-up candidates

When review finds unrelated cleanup or an out-of-scope follow-up worth remembering, include a `## Follow-up candidates` section in the human-facing handoff with one line per candidate:

- Title: <single-line title> | Source: <single-line source>

Do not write `IDEAS.md` during a gated run. Do not add fields to `ReportSchema` version 1. The candidate is ready for a separate `ideas add --title "<title>" --source "<source>"` capture after the run, never during it.

## Handoff

Report the review report path and round, verdict, confidence, lenses run, accepted findings with severity and fix direction, rejected findings with reasons, and next stage. Hand `pass` to `verify-change`. Hand `revise` findings to `write-spec`, then `implement-ticket`, then a fresh review. Escalate blocked, low confidence, missing audits, or cap to the human. Do not merge or deploy.

## Done when

- Every default lens plus any risk-specific lens ran in fresh context.
- The judge deduped findings, recorded rejected findings with reasons, assigned final severity from confidence and impact, and returned one verdict and confidence.
- The review report exists at its next round path and follows the report contract.
- No code, git state, or tracker state changed.
