# Evals

Two things are called evals here, and they answer different questions.

1. **Acceptance scenarios** check that a skill triggers and follows its steps without obvious breakage. They are a smoke gate.
2. **Comparative experiments** estimate whether one skill version, description, or model does better than another on the same scenarios. They need a paired design, repeated runs, and uncertainty.

Acceptance scenarios never support a claim that a change improves outcomes. Use an experiment for that.

The statistical rules follow Anthropic's [statistical approach to model evaluations](https://www.anthropic.com/research/statistical-approach-to-model-evals).

## Acceptance scenarios

Promoted skills need at least three scenarios at `evals/<id>/scenarios.json`. The schema lives in `src/core/contracts/evals.ts`.

```json
{
  "schemaVersion": 1,
  "skill": "write-skill",
  "scenarios": [
    {
      "id": "new-skill-from-scratch",
      "skill": "write-skill",
      "title": "Create a skill for a repeated workflow",
      "prompt": "Help me turn our release checklist into a skill.",
      "rubric": [
        { "id": "asks-placement", "description": "Asks which bucket the skill belongs in." },
        { "id": "writes-evals", "description": "Produces at least three acceptance scenarios." }
      ],
      "tags": ["authoring", "happy-path"]
    }
  ]
}
```

Rules:

- Scenario IDs are unique within a skill. Each scenario belongs to the skill in the filename.
- Each scenario has a non-empty title, prompt, and at least one rubric item.
- Run scenarios in a fresh session. Compare with the skill off when trigger accuracy matters.
- Fixtures live under `evals/<id>/fixtures/` and are referenced by relative path.
- Changing a scenario changes what a later experiment measures. Treat scenario edits as versioned changes.

## Comparative experiments

Experiments live at `evals/<id>/experiments/<name>.json` and follow `ExperimentSchema`.

An experiment records:

- The skill, optional skill version, description, primary metric, and minimum detectable effect.
- `alpha`, target power, and planned repeats per scenario.
- Conditions (for example `skill-off` and `skill-on`, or `v1` and `v2`).
- Models and harnesses under test.
- One run record per sample: scenario ID, condition, epoch, model, harness, score, notes.

### Design rules

- **Pair on the same scenarios.** Every condition runs the same scenario set. Pairing removes scenario difficulty and gives more signal for the same number of runs.
- **Repeat within scenario.** A single run per scenario is a noisy sample. Run each scenario multiple epochs, then average epochs per scenario before any summary.
- **Cluster by scenario.** Repeated epochs of one scenario are not independent samples. The scenario is the unit of analysis. `aggregateByScenario` and `pairedComparison` do this.
- **Plan the sample.** Decide the smallest effect worth detecting, alpha, and power before collecting runs. `planPairedSampleSize` gives a normal-approximation starting point. With few scenarios, only large effects are detectable.
- **Report uncertainty.** Report mean paired difference, standard error, and confidence interval. Do not report a bare average.
- **Record drift.** Store model, harness, date, and skill version. Re-baseline when they change.
- **Do not game the set.** Keep a holdout group of scenarios for final checks when tuning descriptions against scenarios. Track real-session outcomes as the outside check.

## Helpers

`src/core/stats.ts` provides:

- `aggregateByScenario`: per-scenario, per-condition means over epochs.
- `pairedComparison`: paired mean difference, sample standard deviation, standard error, and 95 percent confidence interval using a normal approximation.
- `normalQuantile`: inverse normal CDF for power calculations.
- `planPairedSampleSize`: required scenario count for a paired mean test under the normal approximation.

The normal approximation and 1.96 interval match the reference guidance and are reasonable with enough scenarios. For small samples, treat intervals as rough and prefer more scenarios or a later exact t-based helper. `pairedComparison` fails when fewer than two paired scenarios exist or when all paired differences are identical, because it cannot estimate a meaningful interval from zero spread.
