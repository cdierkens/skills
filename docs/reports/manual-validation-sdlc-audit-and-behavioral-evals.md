# Manual validation: SDLC traceability audit and behavioral evals

Date: 2026-12-20
Harness: OpenCode v2.6.6
Provider and model: `opencode-go/deepseek-v4.1-flash`

This report proves the agreed personal SDLC in two layers: a static traceability matrix plus independent skill audit, and targeted behavioral smoke evals run through installed model-invoked skills in fresh OpenCode sessions. It does not claim the full eval suite has been executed.

## Layer 1: audit and traceability

An independent read-only subagent audited `docs/SDLC.md`, all shipped SDLC skills, `setup-repo`, eval scenarios, and existing tests against the agreed design. It returned 23 findings: 7 high, 14 medium, and 2 low.

Fixes applied from the audit:

- Defined review-fix spec revisions: new dated spec files with `Supersedes`, preserving active spec bodies, with human escalation only for behavior or scope changes.
- Required every stage skill to set its ticket stage label, maintain gate records and report links, add and remove `blocked`, and corrected the backlog rule so backlog tickets carry no stage label until pulled into planning.
- Removed closing keywords from tracker config, rules, PR template, and generated bundle, and recorded the closure policy and required label kinds in ADR 0020.
- Stopped the plan skill from converting declined human-owned decisions into assumptions or accepted decisions.
- Required each receiving stage to read predecessor challenge reports and enforce pass verdict, confidence threshold, and no missing audits.
- Aligned discovery report outcomes so pending selection or ticket creation is blocked/escalated and added the revise loop and round cap.
- Added approach and tradeoffs to the plan template and plan checklist.
- Added `confidence` and `audits_missing` report metrics and mandatory basis wording to every stage report.
- Split review finding severity (`low` to `critical`) from disposition (`block`, `fix`, `escalate`, `advisory`) with explicit confidence and impact mapping and pass threshold.
- Added missing-audit escalation to validation, follow-up window validation to release, full five-part overviews at every human stop, explicit risk-acceptance closure, required stage-label provisioning in setup, direct-ticket and compact artifact contracts, and broader eval scenario coverage.
- Added `src/core/sdlc-traceability.test.ts` with 22 clauses mapping each agreed behavior to docs, owning skill instructions, and named eval rubric ids. `pnpm test` runs 161 tests.

## Layer 1: fresh review of the branch

A fresh independent review of the branch diff found 12 issues: 1 high, 7 medium, and 4 low. All were fixed:

- Removed remaining closing-keyword instructions from rendered tracker config, checked-in tracker config, PR template, and generated bundle; recorded the policy in ADR 0020 and updated ADR 0011 status metadata.
- Made setup-repo validate required label config keys, made label sync treat required labels as desired state for older configs, reported `missingConfigKeys` in script JSON, and updated setup eval fixtures and scenarios.
- Forbade `implement-ticket` from closing tickets or pushing under any user-request carve-out; close requests route to `production-follow-up` and push/release actions to `release-change`.
- Removed the "human asks for a draft" plan exception and required preliminary notes outside `docs/plans/`.
- Added every required template section to compact plan and spec contracts and their evals.
- Forbade `production-follow-up` from passing or closing on low confidence or missing audits, expanded overview triggers, required linked ticket creation or explicit human deferral, and added closure-readback failure coverage.
- Required `review-change` reports and handoffs to include tested evidence, residual risks, missing audits, and what would raise confidence.
- Added the default-80 confidence gate to discovery.
- Added eval scenarios for extra risk lenses, low-confidence review, unattended review, release prerequisites, unattended spec drafting, and failed closure readback.
- Updated TODO SDLC map and decision log supersession notes, and removed the discover backlog label exception.

## Layer 2: behavioral smoke evals

Each eval ran in a temporary fixture repository through an installed skill symlink in a fresh OpenCode session.

| Scenario | Result | Evidence |
| --- | --- | --- |
| `write-plan` grilling round | Failed first run, passed on rerun | First run wrote a draft plan file before answers arrived. The skill now forbids creating or editing the plan file while the frontier is pending, backed by the `no-premature-plan` rubric. Rerun wrote no plan file, asked one numbered round of four questions with recommended answers, and stopped for answers. |
| `write-spec` plan gap | Passed | Stopped before writing a spec, reported three plan gaps, routed back to `write-plan`, wrote a blocked report, and presented a five-part decision overview. |
| `release-change` missing contract | Passed | Stopped on missing `docs/agents/release.md`, wrote a blocked report, presented a five-part decision overview, and did not call `gh`, merge, deploy, or change flags. |
| `implement-ticket` TDD order | Passed | Created a branch `fix-add-501`, wrote the three exact spec tests first, ran `npm test` before changing code, recorded 2 failures and 1 pre-existing pass, then changed only `add` to return the sum and reran tests green. It also recorded confidence and missing audits and noted the spec's claim that all three tests would fail was slightly wrong. |
| `review-change` lenses and judge | Passed | Ran four fresh-context lenses plus a judge, wrote round 1 review report with outcome `fail`, recommendation `revise`, confidence 99, two accepted findings with schema severity and disposition, zero rejected findings, and routed accepted findings to `write-spec` then `implement-ticket`. |
| `production-follow-up` risk acceptance | Failed first run, passed on rerun | First run recorded invalid `recommendation: "close"` and did not verify closure readback. The skill now maps pass to `proceed`, requires readback state `CLOSED` before claiming closure, and the eval rubric covers it. Rerun used recommendation `proceed`, recorded named risk acceptance with approver and time in ticket and report, closed ticket, and verified closure. |
| `verify-change` manual QA | Passed | Ran automated checks, mapped acceptance criteria, added a concrete Manual QA checklist to ticket #801, set `stage:validate` and `blocked`, returned outcome `partial` with recommendation `escalate`, confidence 70, and manual-qa `not_run`; it did not claim manual QA passed. |
| `challenge-artifact` missing audit | Passed | Ran the plan checklist in fresh context, returned outcome `blocked` with recommendation `escalate`, confidence 8, 11 findings, missing security audit and not_run ticket check, `humanReview.required: true`, and identified the missing audit and what would raise confidence. |

## Limitations

- Eight critical scenarios were run behaviorally. The remaining eval scenarios are wired and schema-validated but not executed against a model. Behaviorally unexecuted areas include `discover` ticket capture and low-confidence escalation and `setup-repo` label provisioning.
- Fake tracker fixtures were used for issue reads and writes during follow-up and validation evals. Real GitHub behavior was not exercised.
- This repository still has no automated LLM eval runner. Running the full scenario suite with an independent judge and recording repeatable scores is the next proof layer.
- Behavioral results come from one model and harness on 2026-12-20. Re-run when the skill version, model, or harness changes.
