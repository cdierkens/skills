# 0022 Substantive decision overviews at human gates

Status: accepted
Date: 2026-12-25
Supersedes in part: [0019](0019-personal-sdlc-with-grilling-lenses-and-confidence.md)

## Context

ADR 0019 defined a decision overview as five labels in plain language on one screen: the choice, recommendation, options, consequences, and links. The format is easy to satisfy without telling the reader what they are deciding. A 2026-12-25 plan-approval handoff named the plan path and stage, referred to "the two root causes" without naming them, assumed the reader shared the grilling context, left options as bare labels with no tradeoffs or risks, used a confidence score with no coverage statement as the only evidence, and never said whether the overview was enough to approve or which part of the plan to open.

The five labels are repeated in nine gate skills. The traceability tests and eval rubrics assert only that the labels and the one-screen limit exist, so a mechanically filled overview passes every check.

## Decision

- A decision overview at a human gate or escalation is a self-contained brief for a reader who has not opened the artifact. It states the situation (problem, evidence, why now, and what happens if nothing changes), what the artifact does (the change with causes and decisions named, hard-to-reverse parts and non-goals called out), the tradeoffs and risks (what is given up, rejected alternatives, the main risk and its bound, what is unverified), the recommendation and realistic options with their costs, what the fresh check verified and did not cover, whether the reader must open the artifact and which sections to read, the consequences now and later, and links with the artifact first.
- Always include a read-depth line. Say either "At a glance is enough" and why, or "Open before deciding" with the sections and what to look for.
- Gate briefs pass a stop test before sending. A reader who has not opened the artifact can state the problem, the change, the main tradeoff, and the main risk. The brief says whether at-a-glance is enough or which sections to open. It names the causes and decisions instead of referring to them. The check line states what was verified and what was not. A filled template with only the labels fails.
- The full decision overview applies to gates and escalations. Planning round questions stay compact: each carries the context, the recommendation with its reason, and the tradeoff inline instead of a full brief per question.
- Keep the name "decision overview", the one-screen limit, plain language, and the rule against report fields, check ids, schema or gate jargon. ReportSchema version 1 is unchanged.
- Apply the contract and stop test in `docs/SDLC.md`, all nine gate-emitting stage skills, README, workflow site copy, traceability tests, and eval rubrics. Keep the compact contract inside each skill because skills install standalone, and pin shared phrasing in the traceability tests.
- ADR 0019 remains accepted and its body is unchanged; only its Status line records this partial supersession.

## Consequences

- A reader can decide from the overview without opening the artifact and knows when opening is the right call.
- Each gate carries more content, and the one-screen limit forces the writer to surface the consequential parts and use the read-depth line for the rest.
- The gate contract is duplicated across nine standalone skills, so the traceability tests must pin the shared required elements to prevent drift.
- Generated overview quality cannot be proven statically. Eval rubrics and a manual behavioral check cover it until the repository has an automated LLM eval runner.
