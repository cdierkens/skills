# Challenge ticket drafts

Inputs: the ticket drafts, the approved spec, the challenge-passed plan when present, and `docs/agents/issue-tracker.md`.

| Check id | Try to break |
| --- | --- |
| `tickets-vertical` | A ticket is a horizontal layer, has no independently observable outcome, or bundles unrelated work. |
| `tickets-criteria` | Acceptance criteria are missing, not testable, or do not trace to spec requirements. |
| `tickets-coverage` | A plan slice or spec requirement is uncovered, duplicated, or split into overlapping work. |
| `tickets-dependencies` | Blocked-by links are wrong, missing, or cyclic, or hide the critical path. |
| `tickets-independent` | A ticket cannot be picked up alone with the listed blockers cleared, or needs context that lives only in this conversation. |
| `tickets-scope` | A ticket prescribes internals without need, includes out-of-scope work, or omits an important boundary. |
| `tickets-template` | A ticket draft misses the repo issue template fields, spec link, or clear outcome, or assumes approval to create issues. |
| `tickets-execution` | `HITL` or `AFK` turns are wrong or missing when the workflow uses them, or needless human-only steps appear. |

A passing set covers every spec requirement and plan slice with independently shippable vertical tickets in valid dependency order. After `pass`, H3 is always human before issue creation; this check never creates issues.
