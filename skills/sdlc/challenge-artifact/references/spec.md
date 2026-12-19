# Challenge a spec

Inputs: the spec at `docs/specs/YYYY-MM-DD-<slug>.md`, the brief and discovery when present, and the repo context.

| Check id | Try to break |
| --- | --- |
| `spec-problem` | The problem is vague, ungrounded in evidence, or not tied to affected users and why it matters. |
| `spec-success` | Success signals are not measurable or do not show whether the change worked. |
| `spec-requirements` | A requirement is compound, untestable, or ambiguous, or a proposed solution is smuggled in as a requirement. |
| `spec-criteria` | Acceptance criteria are missing, not testable, do not cover every requirement, or skip important failure and edge cases. |
| `spec-scope` | Scope boundaries or non-goals are missing, or the spec includes work beyond the problem. |
| `spec-tradeoffs` | Decisions have no reason, rejected alternatives are missing, or constraints and risks are not explicit. |
| `spec-questions` | A material open question or assumption is missing, or unresolved product intent is presented as settled. |
| `spec-consistency` | The spec contradicts the brief, an accepted decision, or its own requirements and criteria. |
| `spec-implementation` | Implementation detail exceeds what the requirement needs, or the design is not distinguished from the requirement. |
| `spec-status` | Frontmatter or status is wrong, or a shipped or superseded record was rewritten. |

A passing spec makes the problem, scope, success, requirements, criteria, and non-goals clear enough for a fresh engineer to plan. After `pass`, H2 approval is still required before the spec becomes `active` and moves on to planning or ticketing.
