# Audit checklist

Use this checklist with the deterministic `audit-skills.mjs` output. The script covers mechanical rules; evaluate the semantic checks yourself against the audited files and the source documents.

## Layout rules

Sources: `docs/PLAN.md` (layout, buckets, scripts, measurement), `AGENTS.md`.

- `layout.path`: shipped skills live at `skills/<bucket>/<id>/SKILL.md` with a promoted bucket (`bootstrap`, `sdlc`, `engineering`, `meta`).
- `layout.id`: the directory name is lowercase kebab-case, at most 64 characters, unique across `skills/`, `drafts/`, and `deprecated/`, and matches frontmatter `name`.
- `layout.frontmatter`: YAML frontmatter starts with only `name`, `description`, and optional `disable-model-invocation`. No version or category fields. Description is non-empty, at most 1024 characters, and has no XML tags.
- `layout.size`: `SKILL.md` is at most 500 lines. Detail belongs in `references/`, linked one level deep.
- `layout.structure`: skill folders contain only `SKILL.md`, `references/`, `scripts/`, and `assets/`. No repo docs, tests, or TypeScript source belong inside a skill folder. References stay one level deep.
- `layout.links`: markdown links resolve inside the skill folder. Links from `SKILL.md` point at files no deeper than one level below the skill folder.
- `layout.portability`: instructions use forward-slash relative paths and avoid machine-specific home paths or absolute paths into this repository.
- `layout.style`: no em dashes in instructions or prose.
- `layout.scripts`: `SKILL.md` tells the agent to run `node scripts/<name>.mjs` from the skill directory and never points at TypeScript source. Every referenced bundle exists and has a source in `src/skill-scripts/<bucket>/<id>/<name>.ts`. Every bundle has the generated banner. The audit checks references, source mappings, and banners; the repository build check owns bundle freshness against TypeScript source. No `.ts` files sit in the skill folder. Script output is deterministic, machine-readable JSON where an agent consumes it, and exit codes carry success or failure.

Semantic layout checks:

- Placement follows the ordered placement test and bucket charter. Split skills that straddle buckets by action.
- Invocation is deliberate: setup, destructive, release, and explicit command skills set `disable-model-invocation: true`; reusable discipline skills stay model-invoked with a trigger-rich description.
- Instructions are portable across harnesses, avoid harness-specific tool names, state steps, completion criteria, and output expectations, and use positive guidance.
- Skills that need unattended behavior state it explicitly and never assume consent for external writes.

## Eval rules

Sources: `docs/EVALS.md`, `docs/PLAN.md`, `evals/write-skill/scenarios.json`.

- `eval.scenarios`: `evals/<id>/scenarios.json` exists, decodes with `ScenarioFileSchema`, matches the skill ID, has at least three scenarios, and has unique scenario IDs.
- `eval.scenario-fields`: every scenario has a non-empty title, prompt, and at least one rubric item with unique non-empty IDs and descriptions.
- `eval.fixtures`: scenario fixtures live under `evals/<id>/fixtures/` and resolve to existing files or directories.
- `eval.experiments`: files under `evals/<id>/experiments/*.json` decode with `ExperimentSchema`, match the skill ID, reference declared scenarios, conditions, models, and harnesses, do not duplicate run cells, and stay within planned repeats.
- `eval.experiment-design`: at least two unique conditions, at least one model and harness, planned repeats of at least two, positive minimum detectable effect, a recorded skill version once runs exist, every condition on the same scenario set, and the planned repeat count per scenario and condition.

Semantic eval checks (`semantic.eval-design`):

- At least three scenarios cover the common trigger case, an edge or non-trigger case, and a failure mode where the skill must stop, revise, ask, or escalate.
- Rubrics check observable behavior instead of exact wording, and fixtures are realistic and self-contained.
- Acceptance scenarios are a smoke gate and never proof that a skill version improves outcomes. Claims of improvement need a paired experiment.
- Experiments state the hypothesis or minimum detectable effect, alpha, target power, planned repeats, conditions, models, and harnesses before running.
- Reports of experiment results pair conditions on the same scenarios, average epochs per scenario before aggregation, report uncertainty intervals and scenario counts, and record model, harness, date, and skill version.
- Scenarios used for tuning are not reused as the only final check; a holdout group and real-session outcomes are tracked.

## Measurement rules

Sources: `docs/MEASUREMENT.md`, `docs/SDLC.md`, `docs/PLAN.md`, `docs/RISKS.md`.

- `measurement.report-fields`: skills that hand work to another skill or a human emit a human-facing artifact plus a structured report from `ReportSchema`. Instructions name a `docs/reports/` report path and carry the complete field shapes inline or in a generated reference: `schemaVersion`, `skill`, `skillVersion`, `subject`, `outcome`, `recommendation`, `checks` with `evidence`, `findings`, `assumptions`, `openQuestions`, `uncertainty`, `humanReview`, and `metrics`.
- `measurement.report-policy`: instructions state that evidence comes before confidence, calibration starts `uncalibrated`, `probability` is allowed only when calibrated with documented outcome data, and `humanReview.required` follows policy triggers with reasons listed. Metrics use namespaced names defined by the skill.

Semantic measurement checks (`semantic.measurement-policy`):

- Handoff skills write both outputs and name where the report is written.
- Uncertainty uses a level and basis, never self-assessed confidence dressed up as a probability.
- Human-review triggers include failed required checks, high or critical findings, missing evidence, high uncertainty, and blocking open questions.
- Downstream skills read reports and treat failed checks, open questions, and required human review as gates.
- Calibration is versioned by skill version, model, and harness, and is re-baselined when any of them changes.
- Report examples in skill docs would validate against `ReportSchema` if present.

## Consistency checks (`semantic.consistency`)

- Instructions agree with `docs/PLAN.md`, `docs/EVALS.md`, `docs/MEASUREMENT.md`, `docs/SDLC.md` when the skill is an SDLC stage, and `AGENTS.md`.
- Commands, paths, field names, and examples match the repository files.
- The skill does not claim checks passed, evidence exists, or calibration is valid when the files or script output show otherwise.
- No instructions authorize edits outside the skill's role or skip a required human gate.
