# 0019 Personal SDLC with grilling, lenses, and confidence

Status: accepted; decision-overview portion superseded by [0022](0022-substantive-decision-overviews.md); four-boundary clauses amended in part by [0023](0023-periodic-architecture-audits.md)
Date: 2026-12-20

## Context

The previous SDLC split work into discovery, brief, spec, plan, tickets, implementation, verification, review, integration, and knowledge update with H1 through H5 gates. Chris found the gate context bloated with machine-facing detail and planning did not explore the decision tree with him. A grilling session settled a simpler eight-stage lifecycle: discover or write a ticket, plan with grill-with-docs, spec the code change, implement, run multi-lens review, run other validation, release, and follow production.

## Decision

- Define the lifecycle in `docs/SDLC.md` as eight stages: discover and capture, plan, spec, implement, multi-lens review, other validation, release, and production follow-up.
- Planning is a behavior and systems thinking session using design-tree grilling in frontier rounds with recommended answers. Product, scope, behavior, and hard-to-reverse tradeoffs go to the human; routine reversible choices are recorded. Settled glossary terms and qualifying ADRs are written during the session with in-round human confirmation, like Matt's grill-with-docs.
- The spec is a separate mechanical code-change plan with concrete touchpoints, interfaces, data shapes, test cases, and verification commands. It stops on behavior or scope gaps instead of deciding them. Implementation is mechanical TDD from the approved spec: failing tests first, then code.
- Human stops are plan approval, spec approval, release approval, manual QA, production decisions, and escalations. Plan and spec are approved separately. Auto-progression is allowed only after passing checks with adequate confidence.
- Adversarial checks run fresh-context at plan, spec, review/diff, and release readiness. Each returns pass, revise, or blocked plus confidence, tested evidence, risks, missing audits, and what would raise confidence. Revise loops automatically up to 3 fix-and-check rounds. Low confidence, blocked checks, missing audits, and product or hard-to-reverse decisions escalate to the human.
- Multi-lens review runs four default lenses (behavior and plan conformance, architecture and maintainability, tests and edge cases, security and data safety) and hands findings to a judge. The judge dedupes, rejects weak findings with reasons, sets severity from confidence and impact, and returns one verdict and confidence. Accepted findings route through the spec before implementation.
- Other validation proves the built result against acceptance criteria through commands, acceptance and end-to-end tests, migration dry runs, and manual QA asks recorded in the ticket.
- Release reads a repo-specific `docs/agents/release.md` contract created by repo setup and runs a release-readiness check covering migrations, config, secrets, flags, rollback, observability, and release notes before human release approval. Production follow-up verifies health and success signals, tracks rollout and flag cleanup, opens linked tickets for production issues, and closes the ticket on pass or explicit risk acceptance.
- Tickets are the unit of work, status, and gate record. Tickets carry problem, outcome, evidence, constraints, done criteria, manual QA and follow-up checklists, stage labels, approval records, overviews, and report links. Plan and spec live in repo docs; structured reports live under `docs/reports/`.
- Decision overviews are human-first: the choice, recommendation, options, consequences, and links in plain language, one screen, without report fields or gate jargon.
- Update README, AGENTS.md, site workflow pages, tests, stage skills, and eval scenarios to match. Retire stages that no longer exist.

## Consequences

- Human time concentrates on planning, approving plan and spec, production decisions, and manual QA.
- Plan and spec artifacts are separate and reviewed separately, which adds one gate compared with a shared H3 while keeping product thinking out of spec and implementation.
- Confidence metrics drive progression and review severity, so the library must keep reports queryable across tickets and calibrate thresholds from outcomes over time.
- Fresh-context checks at four boundaries plus judge review increase agent work relative to a single review, balanced by automatic fix loops and escalation caps.
- Release stays repo-specific through the release contract, and non-deployed repos still verify expected behavior in production follow-up.
- Previous SDLC routing and stage ADRs (0012 through 0018) remain historical records where they conflict with this map.
