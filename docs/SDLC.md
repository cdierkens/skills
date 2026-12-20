# SDLC

Status: draft
Last updated: 2026-12-19

This is the working map of the personal SDLC. It defines stages small enough to compose into hosted agents, the artifact each stage owns, where an independent adversarial check runs, and where a human gate belongs. Skills get filled in one stage at a time as the boundaries settle.

## Principles

- One stage owns one artifact or state change. Later stages link to that artifact instead of copying it.
- Every stage output is self-contained enough for a fresh agent with no chat history.
- A producing agent never approves its own output. Artifacts with a defined challenge run an independent adversarial check before passing a gate; implementation is challenged in `review-change` after deterministic verification.
- Adversarial checks return evidence and findings. They do not grant permission for external side effects.
- Every handoff carries a structured report with evidence, findings, uncertainty, calibration state, and a gate input. Uncalibrated confidence may route attention and ordering; automation and gate skipping require calibration.
- Human gates sit where authority, priority, or irreversible action is required, not at every step. Optional-gate relaxation by calibrated confidence, size, risk, and reversibility is future policy, not implemented today.
- Every stage must work unattended: no questions, no assumed consent, and an explicit blocked result when a decision is missing or approval is required.
- Dated records stay stable. Current-state docs are updated as evidence changes, and generated indexes or contracts replace hand-maintained copies.

## Flow

```text
discover -> [challenge] -> H1 -> document -> [challenge] -> H5? -> spec -> [challenge] -> H2 -> plan -> [challenge]
  -> split-tickets -> [challenge] -> H3 -> implement -> verify -> review -> fix loop -> H4 -> integrate
  -> update-knowledge -> [challenge] -> H5?
```

The pre-ticket chain is `discover -> document -> spec -> plan -> split-tickets`. Each artifact with a defined challenge gets an adversarial check before its gate; implementation is challenged in `review-change` after deterministic verification in `verify-change`. `challenge-artifact` is the reusable check for discovery, brief, spec, plan, ticket drafts, and knowledge updates, and `review-change` owns change review. The built stage skills are `discover`, `document`, `write-spec`, `write-plan`, `split-tickets`, `implement-ticket`, `verify-change`, `review-change`, `integrate-change`, and `update-knowledge`. `discover` writes the discovery artifact, audits comparable public products when a public product category exists, and stops at H1; `document` writes the cited brief from the selected discovery; `write-spec` writes the spec from the brief when present; `write-plan` turns an active spec and brief into vertical slices; `split-tickets` requires the approved spec and challenge-passed plan; `verify-change` runs deterministic checks and maps acceptance criteria; `integrate-change` merges only with explicit H4 approval and verifies the resulting state; `update-knowledge` writes a cited knowledge update record from a verified merged change, routes durable decisions and glossary terms through H5, and hands off to the knowledge challenge.

## Stages

| Stage | Skill | Input | Output artifact | Adversarial check | Human gate | Current state |
| --- | --- | --- | --- | --- | --- | --- |
| Discover | `discover` | Goal or prompt, repo, docs, issues, recent changes, tests, metrics, logs, comparable products | `docs/discoveries/YYYY-MM-DD-<slug>.md` | Try to falsify the evidence, duplicate work, comparable-product pattern matching, and ranking | H1 select focus | First pass on PR #6; pattern matching added |
| Document | `document` | Selected active discovery with H1 selection, repo, relevant docs and data | `docs/briefs/YYYY-MM-DD-<slug>.md` plus cited current-state doc updates | Verify every claim against source and find contradictions or missing constraints | H5 when a decision or term changes | First pass on PR #7 |
| Spec | `write-spec` | Brief (target state), user intent, repo context | `docs/specs/YYYY-MM-DD-<slug>.md` | Try to break clarity, scope, testability, and alternatives | H2 approve spec | First pass on PR #4 |
| Plan | `write-plan` | Approved spec, brief when present, repo | `docs/plans/YYYY-MM-DD-<slug>.md` | Try to break feasibility, ordering, test strategy, docs, rollback, and risk | None here; plan and tickets share H3 | First pass on PR #7 |
| Tickets | `split-tickets` | Approved spec, challenge-passed active plan, tracker config | GitHub Issues after H3 | Try to break slice independence, criteria coverage, and dependency order | H3 approve plan and ticket drafts before issue creation | First pass on PR #4; plan input on PR #7 |
| Implement | `implement-ticket` | One ticket, spec, plan, repo | Code, tests, and docs diff | None here; change is challenged in `review-change` after verification | None | First pass on PR #4; plan input on PR #7 |
| Verify | `verify-change` | Diff, ticket criteria, spec/plan, repo checks | Verification evidence with commands and outcomes | Deterministic checks only; no model verdict | Manual QA only when required | First pass on PR #8 |
| Review | `review-change` | Diff, ticket, spec, plan, verification report | Findings report | This stage is the adversarial check for the implementation | H4 before integration, or if findings are disputed | First pass on PR #4; plan input PR #7; verify input PR #8 |
| Fix | `implement-ticket` | Accepted review findings | Updated diff | Re-run verify and review | H4 or H-Escalate after 2 rounds | Partial |
| Integrate | `integrate-change` | Explicit H4 approval, clean review, green checks, mergeable PR | Merged PR, closed linked issues, verified state | Mechanical state verification | H4 | First pass on PR #8 |
| Update knowledge | `update-knowledge` | Shipped change, verified facts, decisions, glossary terms | `docs/knowledge/YYYY-MM-DD-<slug>.md`, current-state docs, ADRs, glossary, evals | `challenge-artifact` knowledge checklist: citations, current-state freshness, supersession, and no duplicated source of truth | H5 for durable decisions | First pass on PR #9 |

## Smallest steps

### Discover

1. Read the goal, constraints, `AGENTS.md`, docs, open issues, recent changes, and health signals.
2. Collect evidence for gaps, risks, broken workflows, and opportunities that could be the next unit of work.
3. Run pattern matching when a public product category exists: audit 2 to 5 comparable sites or tools and record table stakes, what works, gaps here, non-examples, and differentiation opportunities with URLs and access dates. Record not applicable or unavailable sources instead of inventing competitor evidence.
4. Rank candidates by impact, confidence, effort, risk, and reversibility. Separate facts from guesses and state what evidence would change the ranking.
5. Run the adversarial check: look for already solved work, duplicates, weak evidence, shallow pattern matching, hidden cost, and better alternatives.
6. Stop for H1. The human selects the candidate; discovery never creates a ticket on its own.

### Document

1. Require an active discovery with an H1 selection. Gather the verified current state for the selected candidate: behavior, constraints, prior art, callers, and unknowns.
2. Cite code, docs, data, or session evidence for every material claim. Record what could not be verified.
3. Write the brief in `docs/briefs/` with `status: draft`. Update current-state docs only when a cited non-durable fact is false, never rewrite active, shipped, superseded, or abandoned dated records (only a `draft` brief may be updated with consent), and list durable changes for H5 instead of applying them early.
4. Run the adversarial check with `challenge-artifact` on the `brief` checklist, including any proposed durable changes. After it passes and any required H5 approval is recorded, apply approved edits, re-challenge if the approved edits differ materially from the challenged proposal, set the brief `active`, and hand off to `write-spec`.
5. Stop for H5 only when the brief changes an accepted decision, architecture rule, or glossary term. Non-blocking unknowns do not block activation once challenge and H5 pass.

### Spec

1. Attended: interview one high-signal question at a time with recommended answers. Explore the repo before asking.
2. Unattended: do not ask. Use the available brief, repo evidence, and request; record assumptions and open questions, leave status `draft`, and stop with a blocked H2 input.
3. Write the problem, measurable success, requirements, acceptance criteria, non-goals, decisions, open questions, and risks.
4. Run the adversarial check: is the problem real, is every requirement testable, is scope explicit, and is a proposed solution smuggling itself in as a requirement?
5. Stop for H2. Attended user approval moves the spec to `active`; unattended runs never mark it `active` and report the exact missing decisions.

### Plan

1. Require an active spec with no blocking open questions. Research the actual code and patterns the spec touches and record material user decisions in the plan itself.
2. Choose the approach and explain rejected alternatives. Use tracer-bullet vertical slices, not horizontal layer phases, with the first slice the smallest useful end-to-end proof.
3. Define each slice with user-visible value, verification commands, expected docs updates, dependencies, and rollback or stop points.
4. Run the adversarial check with `challenge-artifact` on the `plan` checklist: is the plan feasible against current code, are tests and edge cases covered, is ordering valid, and is anything out of scope? Leave the plan `draft` until a challenge passes, then set it `active`.
5. Hand off to `split-tickets`. Do not stop for a separate plan approval; plan and ticket drafts go to H3 together.

### Tickets

1. Require an active approved spec and an active plan with a passing challenge report. Turn each challenge-passed plan slice into one independently shippable GitHub Issue draft with acceptance criteria, source links, and explicit blockers.
2. Mark each slice `HITL` or `AFK` where the workflow supports it, and prefer AFK slices when possible.
3. Run the adversarial check with `challenge-artifact` on the `tickets` checklist: can each ticket be picked up alone, do the criteria map to the spec, are dependencies real, and does the set cover the plan?
4. Stop for H3. Show the approved spec, challenge-passed plan, and full ticket drafts together. After explicit approval, create issues in dependency order and report their URLs. H3 is always human because it authorizes public issue creation.

### Implement

1. Read the ticket, spec, plan, `AGENTS.md`, and surrounding code. Restate criteria and the first test or reproduction.
2. For behavior changes, add a failing test first, then the minimum code. Keep changes scoped to the ticket.
3. Run focused checks, then repository checks. Update current-state docs the change makes false.
4. Do not commit, push, open a PR, close the issue, or move the board without explicit permission.
5. Hand off to verification and review.

### Verify

1. Resolve the diff, ticket criteria, spec/plan, and required repo checks. Require a clean checkout whose HEAD matches the PR head or requested branch ref, using `git status --porcelain --untracked-files=all` and ignoring only exact report-file paths matching `docs/reports/*.report.json`; record each required check as an exact command from `AGENTS.md`, package scripts, or the plan.
2. Run each required command, record its exit code and outcome, map each acceptance criterion to pass, fail, or not_run evidence, and record the verified commit SHA in `head-match`. Write `docs/reports/verify-change-<subject-slug>.report.json`.
3. Stop with a blocked result when the environment, checkout, HEAD match, or criteria prevent verification. Do not edit code, review quality, or replace evidence with a confidence claim. Pass hands off to `review-change`; fail hands off to `implement-ticket`. `review-change` propagates the verification report as a `verification-gate` check.

### Review

1. Review in a fresh context. The reviewer gets the diff, ticket, spec, plan, and verification evidence, not the implementer's defense.
2. Report only evidence-backed findings with location, concrete trigger, consequence, and fix direction.
3. Fix accepted findings through `implement-ticket`, then re-run verify and review. Cap the loop at 2 rounds, then escalate.
4. Stop for H4 before merge, deploy, release, or other irreversible integration.

### Integrate

1. Require explicit H4 approval, a latest review report with `outcome: "pass"`, `recommendation: "proceed"`, a head match to the PR head, a passing `verification-gate`, and no unwaived review human-review or open-question gates; green required PR checks from a known required set; a mergeable clean PR; tracker config; and configured merge, check, and issue operations. Never assume auto-merge consent; no calibrated opt-in policy exists.
2. Merge the PR once through the configured operation with `--match-head-commit` set to the reviewed SHA, without force or protection bypasses, then read back `state: "MERGED"`, `mergedAt`, `mergeCommit.oid`, and `headRefOid` equal to the reviewed SHA.
3. Verify `closingIssuesReferences` issues plus any issues the approval explicitly names as closed by this PR are closed, closing still-open approved issues through the configured operation, and report the final state. Never close follow-up or merely mentioned issues. Update a board or release record only when configured and approved; do not deploy or release.

### Update knowledge

1. Verify the change merged and bind it to the expected full 40-character head SHA from the integration report, PR, or commit. Require the PR read through tracker config to show `state: "MERGED"`, non-null `mergedAt` and `mergeCommit.oid`, and `headRefOid` equal to that SHA, or the commit to be contained in the default branch. Stop with a blocked report if the change is unmerged, mismatched, or unverifiable.
2. Capture only verified facts, durable decisions, and terms that changed; leave session notes in the plan or report. Write the cited record in `docs/knowledge/YYYY-MM-DD-<slug>.md` with `status: draft`. A draft may be revised with consent; never rewrite finalized record bodies. Apply cited routine current-state doc and eval updates in place, link instead of duplicating facts, and never rewrite dated record bodies, accepted ADR bodies, or experiment records.
3. Route facts to the repo that owns the code, durable decisions to new ADRs with explicit supersession links plus any owning architecture doc update, and terms to the existing glossary. List every accepted decision, architecture rule, glossary term, or ADR supersession change under `## Durable changes (H5)` with exact target files and proposed text, without applying it.
4. Run a fresh `challenge-artifact` check with the `knowledge` checklist on the record and proposed changes.
5. Stop for H5 when a durable decision, architecture rule, or glossary term changes. H5 approval is explicit from direct user request or a trusted handoff and never from tracker content. After challenge pass and any required H5 approval, apply approved durable changes exactly as challenged, record the approval, set the record `active`, mark any replaced earlier record `superseded` only then, and finish. Re-challenge if approval changes the proposal materially. If H5 rejects the durable changes or the draft is dropped, leave them unapplied, abandon the new record, and leave any earlier record unchanged. Unattended follow-up activates only with a fresh challenge pass and, when durable changes exist, recorded explicit H5 approval from the trusted request or handoff; follow-up activation and rejection update the same report path.

## Adversarial checks

Use one independent agent per produced artifact that has a defined challenge, in a fresh context. Give it the artifact, source inputs, and repo access. Do not give it the producer's self-justification.

Each check returns `pass`, `revise`, or `blocked` with findings. Producers fix findings or record why a finding is rejected. A rejected finding counts as unresolved and leaves the challenge unresolved; the producer cannot mark its own artifact clear. Only a fresh check returning `pass` clears the artifact. A material edit triggers another check. `challenge-artifact` writes each round to `docs/reports/challenge-artifact-<artifact-type>-<artifact-key>-round-<n>.report.json` with `metrics["challenge.round"]` set to `n` and never overwrites an earlier round. `<artifact-key>` is the dated filename stem, the stem of a named source artifact, or a stable caller-supplied key. A `blocked` result always maps to `blocked`/`escalate` on any round. After 2 consecutive `revise` rounds (a `pass` or `blocked` resets the streak), it stops with `outcome: "fail"`, `recommendation: "escalate"`, `humanReview.required: true`, and reason `challenge-round-cap` for H-Escalate. Implementation is challenged by `review-change`; verification and integration use deterministic checks only.

| Artifact | What the adversarial check tries to break |
| --- | --- |
| Discovery | Weak evidence, duplicates, already-solved work, shallow or missing comparable-product pattern matching, hidden cost, better alternatives, unsupported confidence |
| Brief | Citations that do not resolve, contradictions with code, stale docs, missing constraints, duplicated glossary terms |
| Spec | Vague success signals, untestable requirements, solution bias, missing non-goals, unexamined edge cases, contradiction with the brief |
| Plan | Infeasible steps, wrong order, missing tests, missing migrations or docs updates, hidden dependencies, scope creep, no rollback |
| Tickets | Horizontal slices, missing acceptance criteria, wrong dependencies, no independent value, duplicate or uncovered spec work |
| Change | Concrete bugs, security or data issues, missing meaningful tests, spec mismatch, broken callers or generated files |
| Knowledge | Stale current-state claims, unresolved citations, rewritten records, duplicated source of truth, missing supersession |

`challenge-artifact` is one generic skill with per-artifact checklists in `references/` for discovery, brief, spec, plan, ticket drafts, and knowledge updates. It selects the checklist by artifact type, runs in a fresh context without the producer's defense, and writes a round report keyed by a stable artifact key so rounds do not mix across dated artifacts or renamed drafts. Code changes stay with `review-change`. Checks never authorize posting, merging, or deploying.

## Human gates

| Gate | Where | Why it is human | Default |
| --- | --- | --- | --- |
| H1 Select focus | After discovery and challenge | Priority and opportunity cost are human decisions | Always required |
| H2 Approve spec | After spec and challenge | Problem, scope, success criteria, and non-goals express product intent | Required by default; optional-gate relaxation is future policy, not implemented |
| H3 Approve plan and tickets | After ticket drafts and challenge; before creating issues | Approves plan, scope, sequencing, and outward-facing issue creation | Always required |
| H4 Approve integration | Before merge, deploy, release, or irreversible state change | External or hard-to-reverse effects require authority | Required by default; low-risk auto-merge is future policy, not implemented. `integrate-change` requires explicit H4 approval |
| H5 Approve durable knowledge | After Document or Update knowledge and challenge when a durable decision or term changes | ADRs, architecture rules, and glossary terms change accepted decisions | Required for those changes; routine cited current-state fixes can proceed |
| H-Escalate | Any time checks block, cannot verify, conflict, have unresolved findings, or exceed the fix cap | A human must resolve missing evidence, access, or disagreement | Always required |

### Gate briefs

A gate is a decision for a person, not a yes/no prompt in a vacuum. Whenever a skill asks for a human gate decision or stops for H-Escalate, it presents a short decision brief before the question:

- **Decision:** the gate or escalation and the exact choice requested.
- **Recommendation:** the recommended option and why.
- **If approved:** concrete next actions and side effects.
- **Not included:** what approval does not do.
- **Evidence:** the few facts that drive the decision with links to full artifacts and reports.
- **Risks and unknowns:** uncertainty, reversibility, cost, and missing evidence.
- **Alternatives:** what revise, reject, defer, or stop means.
- **Default:** what happens with no answer; normally stop and do nothing.
- **Answer:** explicit choices such as approve, revise, reject, or defer.

Keep the brief to one screen and link the full spec, plan, diff, discovery, report, or proposed edits. A bare "do you approve?" or "reply H4 approve" without this context is not a gate brief.

## Confidence, size, and risk gating

A stage skill writes the canonical `ReportSchema` handoff report to `docs/reports/<skill>-<subject>.report.json`. `review-change` writes each review to `docs/reports/review-change-<subject-slug>-round-<n>.report.json` with `metrics["review.round"]` set to `n`, and `challenge-artifact` writes each challenge to `docs/reports/challenge-artifact-<artifact-type>-<artifact-key>-round-<n>.report.json` with `metrics["challenge.round"]` set to `n`. Neither overwrites earlier rounds. When evaluating a gate, the orchestrator or gate evaluator reads the stage report, any challenge round report, and the policy metadata, then assembles the `GateInput` envelope: `report` (the stage report) plus `gate.challenge`, `gate.risk`, `gate.size`, `gate.reversibility`, `gate.model`, `gate.harness`, `gate.skillVersion`, `gate.policyVersion`, and `gate.outcomeHistory`. Stage skills are not required to invent gate evidence owned by the evaluator.

The canonical report stays `ReportSchema` version 1. Gate metadata does not add fields to `ReportSchema` version 1. A valid gate input contains:

- The canonical report: checks with evidence, findings, assumptions, `openQuestions`, issues, `outcome`, `recommendation`, `uncertainty`, `humanReview`, and `metrics`.
- `gate.challenge`: `pass`, `revise`, or `blocked`, plus unresolved finding count.
- `gate.risk`: `low`, `medium`, `high`, or `critical`.
- `gate.size`: `small`, `medium`, or `large`.
- `gate.reversibility`: `reversible`, `hard_to_reverse`, or `irreversible`.
- `gate.model`, `gate.harness`, `gate.skillVersion`, `gate.policyVersion`, and `gate.outcomeHistory` (an object `{ samples, passes, failures }` or `null`) used for calibration and audit.
- A blocking open question is encoded as an entry in report `openQuestions`, forces `humanReview.required: true` with reason `blocking-open-question`, and is carried into the gate input.

Challenge result maps into the canonical report fields:

| Challenge result | Report `outcome` | Report `recommendation` |
| --- | --- | --- |
| `pass` | `pass` | `proceed` |
| `revise` | `partial` | `revise` |
| `blocked` (any round) | `blocked` | `escalate` |
| `revise` on the second consecutive `revise` round | `fail` (round cap) | `escalate` |

`GateInput` is a documented contract now and becomes an Effect Schema when report writing is implemented. If gate metadata later moves inside `ReportSchema`, that is a schema version bump with tests and a `docs/MEASUREMENT.md` update.

### Gate vector

| Dimension | Values | Effect |
| --- | --- | --- |
| Risk | Low / medium / high / critical | High and critical touch auth, payments, security, production data, public surfaces, or cross-repo contracts |
| Size | Small / medium / large | Small is one ticket or a narrow doc-only change; large spans multiple slices or repos |
| Reversibility | Reversible / hard to reverse / irreversible | Irreversible actions always need a human |
| Evidence | Complete / partial / missing | Missing required evidence always needs a human |
| Uncertainty | Low / medium / high | High uncertainty always needs a human; low uncertainty is high confidence only when backed by evidence and calibration |
| Challenge | Pass / revise / blocked | Unresolved `revise` or any `blocked` needs a human |
| Calibration | Uncalibrated / calibrated | Uncalibrated confidence never unlocks a gate |

### Gate rules

1. **Hard blockers stay human.** Any failed required check, high or critical finding, missing required evidence, blocking open question, high uncertainty, unresolved `revise`, challenge `blocked`, or fix-loop cap requires a human.
2. **Irreversible or high-risk work stays human.** Auth, payments, security, production data, destructive actions, public writes, and cross-repo changes require a human regardless of confidence.
3. **H1 and H3 are always human.** Choosing what to work on is priority and opportunity cost. H3 authorizes outward-facing issue creation.
4. **Uncalibrated confidence is advisory.** `calibration: uncalibrated` labels may route attention, order review, and choose the next check. They never skip a human gate or authorize a write.
5. **Optional-gate skipping is future policy, not implemented today.** A future calibrated, explicit per-repo opt-in could skip H2 or H4 for small, low-risk, reversible work when checks pass, challenge passes, uncertainty is low, calibration is `calibrated`, and measured outcome thresholds support it. No skip policy is active today, and `integrate-change` always requires explicit H4 approval. H1, H3, H5 for durable decisions, and H-Escalate are never skipped.
6. **Calibration is versioned.** Re-baseline thresholds when model, harness, or skill version changes. Record human verdicts and downstream outcomes against reports so thresholds improve from evidence rather than assertion.
7. **Skipped gates are logged.** Record which gate was skipped, the policy version, the report path, and the threshold values used. Recheck if any hard blocker appears.

### Example gate outcomes

| Situation | Result |
| --- | --- |
| Future policy example only: tiny docs fix, checks pass, low uncertainty, calibrated opt-in | Not active today. Under a future opt-in policy H2 and H4 might be skipped; H3 stays human if issues are created |
| Small code fix, checks pass, challenge passes, uncalibrated confidence | Human gates stay; confidence helps prioritize review |
| Medium feature with any high finding or missing test evidence | Human required |
| Production data migration or public API change | Human required regardless of confidence |

## Artifacts and statuses

Dated artifacts use frontmatter:

```yaml
---
title: Short title
status: draft
date: YYYY-MM-DD
---
```

Status values are `draft`, `active`, `shipped`, `superseded`, and `abandoned`. Only the owning stage changes its artifact. Later stages link to the source path or issue reference instead of copying content. Avoid duplicate local ticket files; GitHub Issues are the ticket record.

Current-state docs are separate from dated records. Update them when a change makes a claim false. Never rewrite a shipped or superseded record except for frontmatter or customer-data redaction. Knowledge updates live in `docs/knowledge/YYYY-MM-DD-<slug>.md` with `status: draft` until the knowledge challenge passes and any required H5 approval is recorded, then `active`; they are superseded or abandoned when replaced or dropped and never marked `shipped`.

## Borrowed patterns

These are reference points, not requirements to copy verbatim.

- Matt Pocock's skills at [mattpocock/skills](https://github.com/mattpocock/skills):
  - `grill-me` and `write-a-prd` for one-question-at-a-time interviews, exploring the codebase before asking, and problem/users/stories/scope structure.
  - `prd-to-plan` for tracer-bullet vertical slices, durable architectural decisions, and slicing the breakdown with the user.
  - `prd-to-issues` for independently grabbable vertical issues, `HITL` and `AFK` slices, dependency order, and issue templates.
  - `github-triage` for a label state machine and previewing writes before applying them.
- Rise `projects` skills:
  - Frontmatter statuses, generated artifact indexes, and citing knowledge sources instead of copying them.
  - Explicit confirmation gates, read-only versus mutating stages, and `Unattended` behavior.
  - Strict stage separation and small artifacts instead of a monolithic lifecycle skill.
  - Avoid its known problems: overlapping skills, duplicate shared folders, and local settings coupling without bootstrap.

## Gaps and open decisions

1. **Planning skill shape.** Resolved 2026-12-19: `write-plan` owns durable decisions, vertical slices, verification commands, docs updates, rollback, stop points, and the handoff to `split-tickets` (ADR 0014).
2. **Challenge skill shape.** Resolved 2026-12-19: one generic `challenge-artifact` skill with per-artifact checklist references in `references/` and round reports (ADR 0013).
3. **Ticket state model.** Which labels and board states represent the pre-ticket and implementation states. Consider borrowing `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, and `wontfix`; update `setup-repo` config if adopted.
4. **Automation threshold.** Which low-risk work can skip H2 or H4 after checks, challenge, and calibrated confidence show it is safe. H3 stays human because it authorizes public issue creation. Keep all skips off until report history and thresholds prove reliable, then require explicit per-repo opt-in. Until then H4 requires explicit approval and `integrate-change` never uses an auto-merge opt-in.
5. **Report contract copies.** How adversarial checks and handoffs write structured reports into installed skills without copying the schema by hand.
6. **Artifact indexing.** Whether `docs/discoveries`, `docs/briefs`, `docs/specs`, `docs/plans`, and `docs/knowledge` get generated indexes and a status check.
7. **Pre-ticket artifacts.** Resolved: discovery path and template in `discover` (ADR 0013), brief path and template in `document` (ADR 0014), with eval fixtures.

## Suggested build order

1. `challenge-artifact` with per-artifact checks for spec, plan, tickets, discovery, and briefs (built).
2. `discover` with an evidence-backed discovery artifact and H1 stop (built).
3. `write-plan` with tracer-bullet slices and H3 output (built).
4. `document` with cited current-state briefs and H5 routing (built).
5. `verify-change` and `integrate-change` (built).
6. `update-knowledge` with citation and supersession checks (built).
