# Challenge a discovery

Inputs: the discovery artifact at `docs/discoveries/YYYY-MM-DD-<slug>.md`, the goal or prompt, the repo evidence it cites, and any external comparable-product evidence it cites. Check whether the evidence supports the ranking and whether H1 can safely choose from it.

| Check id | Try to break |
| --- | --- |
| `discovery-goal-fit` | Candidates do not advance the stated goal, ignore constraints from `AGENTS.md` or docs, or drift into unrelated cleanup. |
| `discovery-evidence` | A material claim lacks a concrete citation (path, issue, command, metric, log, URL, or access date), cites something that does not resolve, or presents a guess as a fact. |
| `discovery-duplicates` | Existing issues, PRs, branches, specs, docs, or shipped code already solve or cover a candidate and the artifact missed it. |
| `discovery-patterns` | A public product category skips comparable-product research, names comparables without evidence, misses table-stakes features or gaps, copies features without goal fit, or fails to record not-applicable as pass with reason or unavailable sources as `not_run` with the missing source. |
| `discovery-ranking` | Ranking ignores impact, confidence, effort, risk, or reversibility, has no basis for confidence, or does not say what evidence would change the order. |
| `discovery-hidden-cost` | A candidate hides migration, dependency, operational, support, or cross-repo cost that changes its effort or risk. |
| `discovery-alternatives` | A clearly smaller, safer, or better alternative was not considered, or one candidate bundles several unrelated outcomes. |
| `discovery-unknowns` | Unverified constraints, access needs, or open questions are missing or dressed up as facts. |
| `discovery-status` | Frontmatter is missing or invalid, status is wrong, a dated record was rewritten, or an existing draft was duplicated instead of updated. |

A passing discovery has every checklist check evaluated from available evidence, no unsupported claim ranked as fact, at least one evidence-backed candidate, comparable-product research or a documented not-applicable reason, and an explicit ranking. A `not_run` pattern-matching check blocks a pass and maps to `blocked`/`escalate`. Findings that require new investigation or missing evidence are `revise`; a missing artifact or goal is `blocked`. Record confidence with tested evidence, risks, missing audits, and what would raise it. After `pass`, the human selects candidates and decides which tickets to create.
