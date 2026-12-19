# Challenge a brief

Inputs: the brief at `docs/briefs/YYYY-MM-DD-<slug>.md`, the selected discovery, and the repo sources it cites.

| Check id | Try to break |
| --- | --- |
| `brief-discovery` | The brief drops, contradicts, or broadens the selected discovery without evidence. |
| `brief-citations` | A material behavior, constraint, or caller claim has no citation, or its citation does not resolve to the cited fact. |
| `brief-current-state` | A claim contradicts current code, docs, tests, or data, or relies on a stale current-state doc. |
| `brief-constraints` | Hidden dependencies, callers, prior art, operational constraints, or unknowns are missing. |
| `brief-contradictions` | The brief disagrees with itself, a linked spec, or an accepted decision without naming the conflict. |
| `brief-glossary` | Terms conflict with the glossary or domain language, or a new term duplicates or redefines an existing one. |
| `brief-durable` | A durable decision, architecture rule, or glossary change is silently applied instead of routed to H5. |
| `brief-status` | Frontmatter or status is wrong, or a shipped or superseded dated record was rewritten. |

A passing brief verifies every material claim against a current source, records what could not be verified, and keeps durable decisions out of silent edits. After `pass`, continue the lifecycle toward the spec; H5 is required when the brief changes an accepted decision, architecture rule, or glossary term.
