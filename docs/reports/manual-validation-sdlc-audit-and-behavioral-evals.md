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
- Removed closing keywords from tracker config and rules; only `production-follow-up` closes a ticket after pass or explicit risk acceptance.
- Stopped the plan skill from converting declined human-owned decisions into assumptions or accepted decisions.
- Required each receiving stage to read predecessor challenge reports and enforce pass verdict, confidence threshold, and no missing audits.
- Aligned discovery report outcomes so pending selection or ticket creation is blocked/escalated and added the revise loop and round cap.
- Added approach and tradeoffs to the plan template and plan checklist.
- Added `confidence` and `audits_missing` report metrics and mandatory basis wording to every stage report.
- Split review finding severity (`low` to `critical`) from disposition (`block`, `fix`, `escalate`, `advisory`) with explicit confidence and impact mapping and pass threshold.
- Added missing-audit escalation to validation, follow-up window validation to release, full five-part overviews at every human stop, explicit risk-acceptance closure, required stage-label provisioning in setup, direct-ticket and compact artifact contracts, and broader eval scenario coverage.
- Added `src/core/sdlc-traceability.test.ts` with 22 clauses mapping each agreed behavior to docs, owning skill instructions, and named eval rubric ids. `pnpm test` runs 161 tests.

## Layer 2: behavioral smoke evals

Each eval ran in a temporary fixture repository through an installed skill symlink in a fresh OpenCode session.

| Scenario | Result | Evidence |
| --- | --- | --- |
| `write-plan` grilling round | Failed first run, passed on rerun | First run wrote a draft plan file before answers arrived. The skill now forbids creating or editing the plan file while the frontier is pending, backed by the `no-premature-plan` rubric. Rerun wrote no plan file, asked one numbered round of four questions with recommended answers, and stopped for answers. |
| `write-spec` plan gap | Passed | Stopped before writing a spec, reported three plan gaps, routed back to `write-plan`, wrote a blocked report, and presented a five-part decision overview. |
| `release-change` missing contract | Passed | Stopped on missing `docs/agents/release.md`, wrote a blocked report, presented a five-part decision overview, and did not call `gh`, merge, deploy, or change flags. |

## Limitations

- Only three critical scenarios were run behaviorally. The remaining eval scenarios are wired and schema-validated but not executed against a model.
- This repository still has no automated LLM eval runner. Running the full scenario suite with an independent judge and recording repeatable scores is the next proof layer.
- Behavioral results come from one model and harness on 2026-12-20. Re-run when the skill version, model, or harness changes.
