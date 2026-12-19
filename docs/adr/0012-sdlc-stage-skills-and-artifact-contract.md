# 0012 SDLC stage skills and artifact contract

Status: accepted
Date: 2026-12-19

## Context

The library needs its first SDLC skills. The Rise skills repo showed two things to avoid: overlapping stage skills that each restate lifecycle rules, and artifact conventions copied into every skill until they drift. It also showed what works: one skill per stage, artifacts a fresh agent can pick up, explicit confirmation gates, and responsibility boundaries that survive unattended runs.

Hosted agents in internal-ops will eventually invoke these skills without a human in the loop. Skills must not assume a person will answer every question or approve every external write inside the interaction.

## Decision

- Add four small `sdlc` skills, one per stage:
  - `write-spec`: interview and write `docs/specs/YYYY-MM-DD-<slug>.md`.
  - `split-tickets`: turn an approved spec into vertical GitHub Issues.
  - `implement-ticket`: implement one issue with tests and verification.
  - `review-change`: review a diff, branch, or PR and report findings only.
- Keep stage ownership strict:
  - `write-spec` does not plan implementation, create tickets, or edit code.
  - `split-tickets` does not write specs, create local `docs/issues/` copies, or implement.
  - `implement-ticket` does not review its own change, commit, push, or update tracker state without explicit authorization.
  - `review-change` does not edit code, post comments, approve, or merge.
- Specs live in `docs/specs/` with frontmatter `title`, `status`, and `date`. Status starts `draft`, becomes `active` on approval, and can later be `shipped`, `superseded`, or `abandoned`. Only `write-spec` creates specs. `write-spec` sets `draft`, `active`, `abandoned`, or `superseded`; a later integration stage sets `shipped` when the work lands. Shipped and superseded spec bodies are never rewritten.
- Tickets live in GitHub Issues, not duplicate local backlog files. `split-tickets` requires `docs/agents/issue-tracker.md` from `setup-repo` and a spec with `status: active`. It shows full drafts and creates issues only after explicit H3 approval. Labels come from tracker config and only when requested.
- `implement-ticket` reads a GitHub issue through tracker config when given one; pasted ticket text can proceed without tracker config. Git writes, including creating or switching branches, committing, pushing, and tracker writes, require explicit permission. On the default branch it stops and asks for branch permission; unattended runs return a blocked handoff.
- `review-change` runs in a fresh context, does not accept the implementer's summary as evidence, and consumes the diff, ticket or spec, plan when present, and verification evidence. It requires tracker config only when fetching a GitHub PR. A missing core artifact produces a blocked result, never `No findings.`; missing auxiliary context is reported as unverified.
- Each skill writes a `ReportSchema` JSON handoff under `docs/reports/` with the full field shapes and calibration rule inline in its instructions. Reports include the required evidence, findings, assumptions, open questions, uncertainty with calibration state, human review triggers, and metrics. `review-change` findings use the schema severities `low`, `medium`, `high`, and `critical`.
- Stage skills write canonical reports; gate metadata (`GateInput`) is assembled by the orchestrator or gate evaluator from the stage report, adversarial check report, and policy metadata. Generated copies of the report schema are still deferred, so skills carry the full field contract inline.
- Every skill has an `Unattended runs` section. Unattended skills do not ask questions: they use available evidence, stop with a blocked handoff when a decision is missing, and never assume approval for external side effects.
- Skills hand off by naming the next skill and required artifact, without restating the next stage's procedure.

## Consequences

- The SDLC starts as small composable stages that can later become hosted worker steps.
- Specs can be written before tracker setup; only issue-facing stages require `setup-repo` and `gh`.
- There is no duplicate local ticket backlog to drift from GitHub Issues.
- Skills write the report fields inline in their instructions; generated copies of the report schema and generated artifact indexes are still deferred.
- Risks R13 and R14 still apply whenever a stage reads GitHub content or calls `gh`.
