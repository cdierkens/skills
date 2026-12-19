# Challenge a plan

Inputs: the plan at `docs/plans/YYYY-MM-DD-<slug>.md`, the approved spec, the brief when present, and the repo code it touches.

| Check id | Try to break |
| --- | --- |
| `plan-spec-fit` | A slice does not trace to a spec requirement or acceptance criterion, or the plan drops required scope. |
| `plan-feasibility` | Steps assume files, APIs, data, or permissions that do not exist or were not checked against current code. |
| `plan-slices` | Slices are horizontal layers, have no observable value, or cannot ship independently. |
| `plan-ordering` | Dependencies are wrong or missing, cycles exist, or the critical path and parallel work are unclear. |
| `plan-verification` | A slice lacks tests or verification commands, meaningful edge and failure cases, or a way to prove the slice works. |
| `plan-docs` | Required current-state doc, migration, generated file, or contract updates are missing. |
| `plan-risk` | Risks, stop points, rollback, or reversibility are missing or understated. |
| `plan-scope` | The plan smuggles work beyond the spec or leaves scope boundaries implicit. |
| `plan-decisions` | A material user decision is missing from the plan, or a decision contradicts the spec. |
| `plan-status` | Frontmatter or status is wrong, or a dated record was rewritten. |

A passing plan is feasible against current code, slices vertical outcomes in a valid order, and makes verification, docs updates, risks, and rollback explicit. After `pass`, hand off to `split-tickets`; plan and ticket drafts share H3 and there is no separate plan approval.
