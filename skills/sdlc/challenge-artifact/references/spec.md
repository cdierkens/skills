# Challenge a spec

Inputs: the spec at `docs/specs/YYYY-MM-DD-<slug>.md`, the approved plan, its ticket, and the repo context.

| Check id | Try to break |
| --- | --- |
| `spec-plan-fit` | The spec does not trace to the approved plan or drops required scope. |
| `spec-design-decisions` | The spec makes a product, scope, or behavior decision instead of stopping and routing the gap to planning. |
| `spec-touchpoints` | Files, functions, types, interfaces, callers, migrations, or generated files are missing, wrong, or stale against current code. |
| `spec-shapes` | Data and interface shapes, validation, storage changes, or compatibility are ambiguous or missing. |
| `spec-tests` | Test cases are missing, not exact, lack assertions for failure paths or edge cases, or would not fail before implementation. |
| `spec-verification` | Verification commands or expected outcomes are missing, incomplete, or not from the repo. |
| `spec-docs` | Current-state docs, generated updates, migrations, release notes, or rollback steps are missing. |
| `spec-scope` | The spec smuggles work beyond the plan or leaves mechanical scope unclear. |
| `spec-gaps` | Open gaps are hidden rather than routed back to planning. |
| `spec-status` | Frontmatter or status is wrong, or a dated record was rewritten. |

A passing spec is mechanical, complete enough for implementation with no design thinking, and traces every test and touchpoint to the approved plan. Record confidence with tested evidence, risks, missing audits, and what would raise it. After `pass`, the human approves the spec before `implement-ticket`.
