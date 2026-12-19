---
name: write-spec
description: Turn a rough idea or request into a decision-complete spec in docs/specs/. Use before planning or coding a non-trivial change when requirements, scope, or tradeoffs are unresolved. Not for creating tickets, implementation, or code review.
---

# Write a spec

Turn an idea into a written spec another agent or engineer can execute without this conversation. Own the problem, requirements, and tradeoffs. Leave planning, tickets, and code to later stages.

## Before writing

1. Read the repo `AGENTS.md`, related docs, and existing files in `docs/specs/`. Explore the codebase for facts instead of asking questions the repo can answer.
2. Check whether a spec already covers this work. Update it with the user's consent instead of creating a near duplicate.
3. Interview one question at a time. Every question includes your recommended answer. Walk the branches: problem, users, measurable success, scope boundaries, constraints, failure states, rollout or migration, and non-goals.
4. Ask for concrete evidence when an answer is vague ("slow", "confusing", "unreliable"). Do not accept vague answers as requirements.
5. If the user says "just decide" or "skip the questions", state the assumptions you would make, record them as decisions or open questions, and still produce the spec.

## Write the spec

Save to `docs/specs/YYYY-MM-DD-<slug>.md`, creating the directory if needed. Keep implementation detail high level unless the design itself is the requirement.

```markdown
---
title: <Title>
status: draft
date: YYYY-MM-DD
---

# <Title>

## Problem

What is wrong, for whom, and why it matters.

## Goals and success signals

Measurable outcomes and how we will know the change worked.

## Users and use cases

Primary and secondary users, their context, and the workaround they use today.

## Requirements

1. Numbered, testable requirements.
2. Keep each requirement singular.

## Acceptance criteria

- [ ] A testable condition that proves the requirement is met.

## Non-goals

What is explicitly out of scope.

## Decisions

Chosen options, tradeoffs, and the reason for each.

## Open questions

Questions that still block confidence, or `None`.

## Risks and rollback

Failure modes, dependencies, and how to back out.
```

Set `status: draft` while requirements are still being discussed. Change it to `active` only after the user approves the requirements. Set `status: abandoned` if dropped. Use `status: superseded` when another spec replaces it.

## Unattended runs

If no human can answer questions, gather what the repo can answer and stop with the draft and explicit open questions. Do not invent product requirements or mark the spec `active`.

## Handoff

Report the spec path, a short summary, any unresolved decisions, and that `split-tickets` is the next stage once the spec is `active`. Do not edit source code or create tracker issues.

## Done when

- The spec exists at the right path with required frontmatter and sections.
- Every requirement is singular and testable, with acceptance criteria.
- Decisions, assumptions, and open questions are explicit.
- `status` matches reality.
- No source files or tracker state changed.
