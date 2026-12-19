import { Schema } from "effect";

export const RubricItemSchema = Schema.Struct({
  id: Schema.String,
  description: Schema.String,
  weight: Schema.optionalKey(Schema.Number.check(Schema.isGreaterThanOrEqualTo(0))),
});

export const ScenarioSchema = Schema.Struct({
  id: Schema.String,
  skill: Schema.String,
  title: Schema.String,
  prompt: Schema.String,
  fixture: Schema.optionalKey(Schema.String),
  rubric: Schema.Array(RubricItemSchema),
  tags: Schema.Array(Schema.String),
});

export const ScenarioFileSchema = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  skill: Schema.String,
  scenarios: Schema.Array(ScenarioSchema),
});

export const EvalRunSchema = Schema.Struct({
  scenarioId: Schema.String,
  condition: Schema.String,
  epoch: Schema.Number.check(Schema.isGreaterThanOrEqualTo(1)),
  model: Schema.String,
  harness: Schema.String,
  score: Schema.Number,
  notes: Schema.optionalKey(Schema.String),
});

export const ExperimentSchema = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  id: Schema.String,
  skill: Schema.String,
  skillVersion: Schema.optionalKey(Schema.String),
  description: Schema.String,
  primaryMetric: Schema.String,
  minDetectableEffect: Schema.Number,
  alpha: Schema.Number.check(Schema.isBetween({ minimum: 0.000001, maximum: 0.999999 })),
  targetPower: Schema.Number.check(Schema.isBetween({ minimum: 0.000001, maximum: 0.999999 })),
  plannedRepeats: Schema.Number.check(Schema.isGreaterThanOrEqualTo(1)),
  conditions: Schema.Array(Schema.String),
  models: Schema.Array(Schema.String),
  harnesses: Schema.Array(Schema.String),
  runs: Schema.Array(EvalRunSchema),
  notes: Schema.optionalKey(Schema.String),
});

export type Scenario = typeof ScenarioSchema.Type;
export type ScenarioFile = typeof ScenarioFileSchema.Type;
export type Experiment = typeof ExperimentSchema.Type;
