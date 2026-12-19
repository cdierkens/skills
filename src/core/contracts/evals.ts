import { Schema } from "effect";

export const RubricItemSchema = Schema.Struct({
  description: Schema.String,
  id: Schema.String,
  weight: Schema.optionalKey(Schema.Number.check(Schema.isGreaterThanOrEqualTo(0))),
});

export const ScenarioSchema = Schema.Struct({
  fixture: Schema.optionalKey(Schema.String),
  id: Schema.String,
  prompt: Schema.String,
  rubric: Schema.Array(RubricItemSchema),
  skill: Schema.String,
  tags: Schema.Array(Schema.String),
  title: Schema.String,
});

export const ScenarioFileSchema = Schema.Struct({
  scenarios: Schema.Array(ScenarioSchema),
  schemaVersion: Schema.Literal(1),
  skill: Schema.String,
});

export const EvalRunSchema = Schema.Struct({
  condition: Schema.String,
  epoch: Schema.Number.check(Schema.isGreaterThanOrEqualTo(1)),
  harness: Schema.String,
  model: Schema.String,
  notes: Schema.optionalKey(Schema.String),
  scenarioId: Schema.String,
  score: Schema.Number,
});

export const ExperimentSchema = Schema.Struct({
  alpha: Schema.Number.check(Schema.isBetween({ maximum: 0.999999, minimum: 0.000001 })),
  conditions: Schema.Array(Schema.String),
  description: Schema.String,
  harnesses: Schema.Array(Schema.String),
  id: Schema.String,
  minDetectableEffect: Schema.Number,
  models: Schema.Array(Schema.String),
  notes: Schema.optionalKey(Schema.String),
  plannedRepeats: Schema.Number.check(Schema.isGreaterThanOrEqualTo(1)),
  primaryMetric: Schema.String,
  runs: Schema.Array(EvalRunSchema),
  schemaVersion: Schema.Literal(1),
  skill: Schema.String,
  skillVersion: Schema.optionalKey(Schema.String),
  targetPower: Schema.Number.check(Schema.isBetween({ maximum: 0.999999, minimum: 0.000001 })),
});

export type Experiment = typeof ExperimentSchema.Type;
export type Scenario = typeof ScenarioSchema.Type;
export type ScenarioFile = typeof ScenarioFileSchema.Type;
