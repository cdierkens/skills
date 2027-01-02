# 0029 Context packets and fresh sessions

Status: accepted
Date: 2027-01-02

## Context

On 2027-01-01, three SDLC chains consumed about 2.6B of the day's 3.0B tokens. Almost all of it was cache reads from long-lived root sessions and repeated fresh-context subagents that reloaded large repository contexts. Rounds kept running after human approval, and each new dated revision restarted round counts while root sessions stayed alive for hundreds of steps at roughly 200k to 440k tokens of context per step.

A round cap alone only stops automated loops. When a human wants extra rounds to get a change right, each additional round still needs to be cheap.

## Decision

- Each SDLC stage and each review, challenge, or fix cycle runs in a fresh session from a compact `Next session` handoff block: ticket, next skill, artifact and report paths, one-line state, and first action.
- Fresh-context subagents receive a compact context packet capped around 25k tokens: ticket and acceptance-criteria excerpts, artifact paths and sections, changed files and diff hunks, prior findings, and exact repo files or line ranges. Packets exclude chat history, producer defense, full repo listings, generated or dependency trees, and pasted report bodies.
- Subagents read only packet paths and line ranges, return findings only, never spawn subagents, and record `not_run` or missing evidence with the exact needed path and range instead of exploring the repo.
- Review cycles share one packet across lenses. Reruns after a fix use a new fresh cycle and packet over changed files and prior findings, rerun only lenses whose findings were fixed or whose surface changed plus the judge, and record skipped lenses and reasons.
- Short-lived producing sessions stop at `revise` with a compact fix handoff instead of looping fixes and rechecks inside one session.

## Consequences

- Extra human-approved rounds stay affordable because each round starts from a small packet instead of carrying the full transcript and repository.
- The minimum viable read list must be assembled before a check starts. Missing evidence yields `not_run` with an exact path instead of an open-ended repo search.
- Existing evidence quality gates, confidence thresholds, and round caps remain unchanged.
