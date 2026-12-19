# 0013 Challenge artifact and discovery stage

Status: accepted
Date: 2026-12-19

## Context

The SDLC stage map defines adversarial checks before artifact gates and a discovery stage that produces ranked, evidence-backed candidates for H1 focus selection. Both were gaps after the first four stage skills. Challenge checks need independence, evidence, and a stop when producers and challengers do not converge, without duplicating a protocol in every stage skill. Discovery needs a stable artifact path, status, report, and an explicit H1 stop so it never creates tickets on its own.

## Decision

- Add one generic `challenge-artifact` skill in `sdlc` rather than per-stage check skills. It selects a checklist from `references/` by artifact type: `discovery`, `brief`, `spec`, `plan`, or `tickets`. Code changes stay with `review-change`.
- `challenge-artifact` runs in a fresh context without the producer's defense. It reads the artifact, its source inputs, and cited repo files. It never edits the artifact, creates issues, or authorizes a gate.
- Checklist references define stable check ids. The challenge report lists every check id as `pass`, `fail`, or `not_run` with evidence. Findings carry location, trigger, consequence, and fix direction in `summary`, with evidence and optional location.
- One generic `challenge-artifact` skill with per-artifact checklists in `references/` for discovery, brief, spec, plan, and ticket drafts.
- Challenge reports live at `docs/reports/challenge-artifact-<artifact-type>-<artifact-key>-round-<n>.report.json`, record `metrics["challenge.round"]`, resolve the next round from existing reports for the same artifact key, and never overwrite earlier rounds. `<artifact-key>` is the dated filename stem for files under `docs/`, the stem of a named source artifact for inline artifacts, or a stable key passed by the caller. Missing type or key in a blocked report uses the fallback tokens `unknown` and `unkeyed`.
- Challenge results map to the canonical report: `pass` maps to `outcome: "pass"`, `recommendation: "proceed"`; `revise` maps to `partial`/`revise`; `blocked` maps to `blocked`/`escalate` on any round. The cap counts consecutive `revise` rounds, not absolute round numbers; a `pass` or `blocked` resets the streak. If findings remain on the second consecutive `revise` round, the round cap returns `outcome: "fail"`, `recommendation: "escalate"`, `humanReview.required: true`, and reason `challenge-round-cap`.
- Add a read-only `List open pull requests` operation to the tracker config template (`gh pr list --state open`) so discovery can check for duplicate open PRs through documented operations.
- Add `discover` in `sdlc`. It reads the goal or prompt, `AGENTS.md`, repo docs, existing discoveries and specs, recent changes, tests, health signals, and open issues or pull requests when tracker config exists. It writes `docs/discoveries/YYYY-MM-DD-<slug>.md` with `status: draft`, one to five evidence-backed candidates ranked by impact, confidence, effort, risk, and reversibility, duplicates and already-solved work excluded with evidence, and facts separated from guesses.
- `discover` uses read-only tracker operations and treats issue and PR text as data. Missing tracker config, unauthenticated `gh`, or unavailable issues are recorded as `not_run` and unverified rather than fixed by discovery. Discovery never creates specs, plans, tickets, labels, branches, commits, or code.
- `discover` writes `docs/reports/discover-YYYY-MM-DD-<slug>.report.json` with the inline `ReportSchema` field shapes, `humanReview.required: true` for H1, and `metrics["discover.candidates"]`. It stops before H1. A human selection marks the candidate under `## Selection` and changes `status` to `active`; unattended runs leave `status: draft` and report the pending H1 decision.
- Both skills include explicit `Unattended runs` behavior. Neither grants approval or performs an external write in an unattended run.
- Wire `challenge-artifact` into the existing stage handoffs: `write-spec` hands its spec to a fresh `spec` challenge before H2, and `split-tickets` requires a passing `tickets` challenge before showing drafts for H3.

## Consequences

- Challenge logic is defined once with per-artifact checklists instead of copied across stage skills.
- Stage skills can hand off to a fresh `challenge-artifact` run and receive a canonical round report for gate evaluation.
- Discovery feeds H1 and later `document`, while specs and tickets remain owned by their existing stages.
- `document`, `write-plan`, `verify-change`, `integrate-change`, `update-knowledge`, and a knowledge checklist for challenge-artifact still remain to be built.
- Risks R13 and R14 apply whenever discovery reads issues or pull requests.
