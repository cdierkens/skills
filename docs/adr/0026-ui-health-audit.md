# 0026 UI health audit skill

Status: accepted
Date: 2026-12-31

## Context

ADR 0023 added `audit-architecture` as a periodic checkpoint for correctness, readability, architecture, security, and performance. It treats shared UI pieces as one architecture check and gates improvement selection behind a fresh challenge check and ticket capture. It does not provide repeatable numeric UI health metrics for comparing repositories or measuring changes over time, and it should not be overloaded with a lighter measurement workflow.

The article and measurement work needs comparable baselines for primitive reuse, isolated story coverage, token and style drift, component override surface, and guardrail drift. These signals are static, deterministic, and most useful when snapshots are written repeatedly and compared side by side. They also need to work across React/TSX and Vue SFC repositories without requiring Storybook, a component library, or a runtime.

## Decision

- Add `audit-ui` as a user-invoked `sdlc` skill beside the stage chain and `audit-architecture`. It audits one repository per run, supports optional `--root`, and never runs target install, build, test, typecheck, browser, screenshot, or deploy commands.
- Measure v1 signals statically: primitive reuse, isolated story and state coverage, token and style drift, component override and escape-hatch surface, and configurable guardrail counts for TypeScript type assertions and raw `try/catch`. Duplicate or near-duplicate component detection, runtime rendering, and subjective UX grading stay out of scope.
- Read optional `docs/agents/ui-audit.md` YAML frontmatter with `schemaVersion: 1`. Config paths and globs are repository-relative and reject absolute entries, traversal, and symlink redirects even inside the repository. Config validation is whole-config: any malformed YAML, wrong version, unknown key, wrong type, or invalid entry invalidates the entire config; no partial config fields are used. A missing or invalid default config falls back to conservative generic checks and marks primitive-dependent checks `not_run`; a missing, unsafe, unreadable, or content-invalid explicit `--config` blocks the scan, sets all non-config checks to `not_run` with zero scan metrics, and writes only a safe blocked report when output containment allows.
- Write a dated audit to `docs/audits/YYYY-MM-DD-ui-<slug>.md` and a `ReportSchema` version 1 report with `ui.*` metrics to `docs/reports/audit-ui-YYYY-MM-DD-ui-<slug>.report.json`. Use the next free numeric suffix for both files when either exists; never overwrite prior snapshots. Resolve containment and symlinks, create missing directories only under a verified ancestor, and write through exclusive no-follow temporary files followed by atomic rename.
- Keep checks, outcomes, and human review consistent with `docs/MEASUREMENT.md`. A check is `pass` when its family was evaluated, including when drift findings exist; drift lives in `findings` and `metrics`. A check is `fail` for config or evidence validation failure and `not_run` when required config or sources are missing. `outcome: pass` and `recommendation: proceed` mean all required checks ran even with low or medium drift findings; `outcome: partial` and `recommendation: revise` mean a missing or invalid default config or required checks `not_run` or default-config/evidence validation failed; `outcome: blocked` and `recommendation: escalate` mean the root is unreadable, an explicit `--config` is missing, unsafe, unreadable, or content-invalid, or the output path is unsafe or unwritable. `humanReview.required` is true for partial or blocked scans, missing evidence, or open questions, and false for a complete scan with only low or medium findings. Calibration stays uncalibrated.
- Keep the skill lightweight: no improvement ranking, human selection, backlog ticket capture, or fresh challenge gate. Findings are deterministic, aggregated per rule and file, use low or medium severity only, and cite paths, line numbers, rules, and counts instead of raw source snippets. Blocking config or containment failures are represented in check statuses and outcome rather than high or critical findings.
- Reuse existing report, path containment, YAML parsing, and script bundle conventions, but define a dedicated config schema for this skill rather than reusing the skill-frontmatter parser, which only accepts skill fields.

## Consequences

- UI health snapshots are repeatable and comparable through fixed `ui.*` metrics without changing the heavier `audit-architecture` workflow.
- Reports distinguish scan completeness from repository health, so a complete baseline with drift findings is not misread as a failed audit or a release gate.
- Missing config yields useful generic metrics with explicit `not_run` primitive and story checks; full primitive metrics require a small config file in the target repository.
- Static heuristics have documented false-positive and false-negative limits; rendered behavior and screenshots remain a separate verification mechanism.
- Generated catalogs, SDLC docs, TODO decision log row 26, and pinned docs tests update with the skill; ADR 0023 remains unchanged.
