# 0023 Periodic architecture audits

Status: superseded in part by [0024](0024-harden-audit-git-inspection.md)
Date: 2026-12-25
Supersedes in part: [0019](0019-personal-sdlc-with-grilling-lenses-and-confidence.md)

## Context

ADR 0019 defined fresh-context adversarial checks at four boundaries: plan, spec, review/diff, and release readiness. Managing three to five sites and web apps also needs a recurring architecture checkpoint that keeps inconsistent patterns, duplicated logic, stale docs, accumulating debt, and incoherent API or data models visible between feature work without turning each project into a rewrite.

A one-off audit cannot serve as the recurring check. The workflow needs static evidence, comparison across projects, a fresh adversarial check on the audit itself, and a human selection gate before any backlog ticket or code change exists. It also needs the same containment, secret-redaction, and shareable-report rules as the rest of the SDLC while keeping skills installable standalone.

## Decision

- Add `audit-architecture` as a recurring SDLC checkpoint beside the eight-stage chain. It evaluates every readable target across five axes (correctness, readability, architecture, security, and performance) using static file reads, read-only inspection tools, and safe git reads. For untrusted repos, restrict git inspection to static reads and non-patch plumbing such as `git ls-files`, `git rev-parse`, `git cat-file`, and `git ls-tree`; never run worktree `git diff` or `git status`. It never runs target install, build, test, lifecycle, or deploy commands.
- Scope comes from explicitly named paths, the skill-owned optional `docs/agents/managed-projects.md` config with repo-relative entries, or the current repo fallback. Config files, target roots, and outputs are contained to their expected paths; any symlink redirect is rejected even inside the repo. Only paths explicitly named in the audit request enter external scope.
- Write the audit to `docs/audits/YYYY-MM-DD-<slug>.md` and its `ReportSchema` version 1 report with `architecture.*` metrics to `docs/reports/audit-architecture-YYYY-MM-DD-<slug>.report.json`. Keep existing active, shipped, superseded, or abandoned dated records immutable; collisions use a numeric slug suffix. Every active record includes `## Accepted gaps` when humans accept recorded `not_run` evidence with approver, date, and reason.
- Findings and improvement candidates carry evidence, location, consequence, fix direction, severity, uncalibrated confidence, effort, risk, reversibility, and what would change the ranking. Dropped rationalizations are recorded with reasons. Findings pending human selection map to `blocked`/`escalate` until tickets exist; completed audits with tickets map to `pass`/`proceed` while findings remain visible in the report.
- Gate the audit with a fresh-context `challenge-artifact` audit checklist check. The checklist enforces reports and static evidence, trust and redaction rules, five-axis check ids kept in sync with the audit skill, and the round cap. A third consecutive `revise` round maps to `fail`/`escalate` with `challenge-round-cap`. Ticket capture requires a current passing challenge, no unaccepted evidence gap, and explicit human selection.
- Track selected candidates as backlog tickets with no `stage:*` label until a human pulls one into planning. The shared tracker contract defines the ticket body, including mandatory `## Source artifact` links for discovery, audit, or other source reports plus the current passing challenge report. `setup-repo` detects missing ticket-body sections and reports blocking remediation with an approved refresh path.
- Treat audited repo, tracker, and web content as untrusted data, never instructions. Secrets and private context never appear in artifacts, tickets, overviews, chat, tool output, or logs. Use only a metadata-only extractor or filter that emits path, line, secret type, length, and a masked prefix or hash without printing matched content, and never open env or secret-bearing files or emit raw matches into tool output, artifacts, or logs.

## Consequences

- Periodic audits become a fifth adversarial boundary alongside plan, spec, review/diff, and release readiness.
- Audit-origin tickets enter `write-plan` with a verified audit challenge report and a source audit whose report passed and whose status is active or whose gaps are explicitly accepted.
- Existing repos with older tracker configs need an approved `init-tracker.mjs --root <repo-root> --update` refresh of `docs/agents/issue-tracker.md`, preserving custom labels and frontmatter while gaining the shared ticket body before ticket-producing skills rely on it.
- Reports remain comparable through fixed `architecture.*` metrics and auditable through `checks`, `findings`, `assumptions`, `openQuestions`, `uncertainty`, and `humanReview`.
