# Challenge a plan

Inputs: the plan at `docs/plans/YYYY-MM-DD-<slug>.md`, its ticket, the approved inputs and docs, and the repo code and glossary it cites.

| Check id | Try to break |
| --- | --- |
| `plan-ticket-fit` | The plan drops, contradicts, or broadens the ticket problem, outcome, or done criteria without evidence. |
| `plan-approach` | The chosen approach and its main tradeoffs are missing, unclear, or not grounded in the repo and behavior constraints. |
| `plan-evidence` | A material behavior, constraint, caller, or repo claim has no citation, or its citation does not resolve to the cited fact. |
| `plan-decisions` | A decision contradicts a settled answer or an accepted decision, or a routine choice was hidden instead of recorded. |
| `plan-human-decisions` | A product, scope, behavior, or hard-to-reverse tradeoff was decided without the human, or an open branch was silently assumed. |
| `plan-behavior-paths` | Behavior, state, failure, recovery, migration, or edge-case paths are missing or under-specified. |
| `plan-slices` | Slices are horizontal layers, lack observable value, cannot be verified independently, or are ordered impossibly. |
| `plan-verification` | A slice lacks tests or verification commands, meaningful edge and failure cases, or a way to prove it works. |
| `plan-risk` | Risks, rollback, stop points, or reversibility are missing or understated. |
| `plan-docs` | Glossary, ADR, current-state docs, migrations, or generated-file updates are missing or contradict accepted docs. |
| `plan-status` | Frontmatter or status is wrong, or an earlier dated record was rewritten. |

A passing plan is grounded in current code, records settled decisions and rejected alternatives, covers behavior and failure paths, slices vertical outcomes in a valid order, and makes verification and rollback explicit. Record confidence with the evidence tested, risks, missing audits, and what would raise it. After `pass`, the human approves the plan before `write-spec`.
