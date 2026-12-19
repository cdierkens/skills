# 0016 Update knowledge stage and checklist

Status: accepted
Date: 2026-12-19

## Context

The SDLC chain moved work through integration, but no skill owned capturing the resulting knowledge. Verified facts, durable decisions, glossary terms, and eval changes had no stage, path, challenge, or H5 handoff. `challenge-artifact` also lacked the knowledge checklist named in ADR 0013, so durable knowledge proposals had no stable artifact to challenge before approval. Dated records, accepted ADRs, and duplicated facts needed explicit protection.

## Decision

- Add `update-knowledge` in `sdlc`. It requires verified merged-change evidence: a passing `integrate-change` report with passing `merge` and `post-state` checks, a PR read as `MERGED` through tracker config, or a commit contained in the repo's default branch. A passing report, green review, or local commit alone is not merged-state proof. Missing, unmerged, or unverifiable evidence blocks with no record or doc edits.
- `update-knowledge` writes `docs/knowledge/YYYY-MM-DD-<slug>.md` with frontmatter `title`, `status: draft`, and `date`, plus sections for source change, verified facts, current-state updates, eval updates, durable changes for H5, supersession, and left-out or unverified items. The record becomes `active` after a fresh knowledge challenge passes and any required H5 approval is recorded; it is `superseded` or `abandoned` when replaced or dropped, and never `shipped`.
- It routes facts to the owning current-state doc, durable decisions and architecture rules to ADRs, terms to the repo glossary, and skill behavior changes to evals. Routine cited non-durable current-state doc and eval updates are applied in place and recorded. Accepted decision, architecture rule, glossary, and ADR supersession changes are listed under `## Durable changes (H5)` with exact target files and proposed text and are not applied before H5.
- Superseding an accepted ADR creates a new ADR with a `Supersedes` link and changes only the old ADR `Status:` metadata line to point at the replacement; the old ADR body is never rewritten. A repo with no glossary proposes creating `docs/glossary.md` under H5 instead of inventing a second glossary. Existing discovery, brief, spec, plan, knowledge, shipped record, experiment, and accepted ADR bodies are never rewritten. Facts owned by another repo are recorded as follow-ups, not copied here.
- Add the `knowledge` checklist to `challenge-artifact` at `skills/sdlc/challenge-artifact/references/knowledge.md`. It infers the type from `docs/knowledge/` and uses check ids `knowledge-shipped-change`, `knowledge-citations`, `knowledge-current-state`, `knowledge-source-of-truth`, `knowledge-supersession`, `knowledge-durable`, `knowledge-evals`, and `knowledge-status`. Its report path is `docs/reports/challenge-artifact-knowledge-<knowledge-key>-round-<n>.report.json`, with the knowledge record's dated filename stem as the caller-supplied key, and the standard pass, revise, blocked, and round-cap mapping applies.
- After a fresh challenge pass, a follow-up update applies approved durable changes exactly as challenged, records the approval, and sets the record `active`. If H5 approval changes the proposal materially, the record is updated and re-challenged before applying it. If H5 rejects the durable changes, they stay unapplied and the record becomes `abandoned`.
- `update-knowledge` writes `docs/reports/update-knowledge-YYYY-MM-DD-<slug>.report.json` with checks `shipped-change`, `evidence`, `current-state`, `source-of-truth`, `supersession`, `knowledge-record`, `h5-routing`, and `eval-updates`; metrics `knowledge.citations`, `knowledge.current_state_updates`, `knowledge.eval_updates`, `knowledge.durable_changes`, and `knowledge.supersessions`; uncalibrated uncertainty by default; explicit H5 and shipped-change human-review triggers; and unattended behavior that never assumes H5 approval or writes a record when the shipped change is unverified.
- Wire the handoff from `integrate-change` to `update-knowledge`, document the new artifact in `docs/SDLC.md`, add eval scenarios and fixtures for the stage and the knowledge checklist, and update `TODO.md`.

## Consequences

- The SDLC stage chain is implemented end to end through knowledge capture and H5.
- Durable knowledge proposals persist in a draft record, so a fresh challenge and a later H5 approval see the same exact proposal without duplicating current-state sources.
- Routine cited fixes can land after a passing challenge, while accepted decisions, glossary changes, and ADR supersession remain human-gated.
- Generated artifact indexes and report contract copies remain deferred; risks R11, R12, and R13 still apply.
