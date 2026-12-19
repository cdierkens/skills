# 0006 Stats-ready measurement core

Status: accepted
Date: 2026-12-19

## Context

Skill output is usually free Markdown handed to the next skill or a human. That hides whether checks ran, what evidence supports a claim, how uncertain the result is, and when a human needs to step in. Evaluation needs to follow the statistical lessons from Anthropic's model-eval work: many samples, clustered repeats, paired comparisons, and power analysis. Model self-report is not a calibrated probability.

## Decision

- Measurement is part of the core. `src/core/contracts/` defines Effect Schemas for a runtime handoff report, eval scenario, and experiment record. `src/core/stats/` holds tested helpers for per-scenario aggregation, paired differences, confidence intervals, and power planning.
- Skills that hand work to another skill or a human emit the human-facing artifact plus a structured JSON report. Chat-only skills may skip it.
- The report envelope carries identity, outcome, recommendation, checks with evidence, findings, assumptions and open questions, uncertainty, human-review triggers, and skill-specific metrics.
- Uncertainty is `low`, `medium`, or `high` with a basis and `calibration: uncalibrated | calibrated`. Numeric probabilities require recorded calibration data.
- Skills that emit reports get a generated copy of the report contract in `references/`, checked by the build, so installed skills stay self-contained.
- Eval scenarios live at `evals/<id>/scenarios.json`; experiments live under `evals/<id>/experiments/`. Promoted skills require at least three scenarios.
- Eval design uses paired conditions on the same scenarios, repeated epochs clustered by scenario, sample size chosen before the run, and uncertainty reported alongside scores. Acceptance scenarios are a smoke gate and never proof of improvement.
- Human verdicts and real outcomes are recorded against reports to calibrate uncertainty and tune human-review thresholds.
- No automated LLM eval runner in v0. Protocols live in `docs/MEASUREMENT.md` and `docs/EVALS.md`.

## Consequences

- Every SDLC handoff can carry evidence and uncertainty in a machine-readable form.
- The library can aggregate metrics and compare skill versions without scraping Markdown.
- Skills that hand off artifacts carry more structure and token cost; the envelope stays minimal and chat-only skills are exempt.
- Risks R7 through R10 cover false precision, Goodhart effects, schema friction, and drift across models and harnesses.
