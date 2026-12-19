import { Schema } from "effect";

export const UncertaintyLevelSchema = Schema.Literals(["low", "medium", "high"]);
export const CheckStatusSchema = Schema.Literals(["pass", "fail", "not_run"]);
export const OutcomeSchema = Schema.Literals(["pass", "fail", "partial", "blocked"]);
export const RecommendationSchema = Schema.Literals(["proceed", "revise", "escalate"]);
export const SeveritySchema = Schema.Literals(["low", "medium", "high", "critical"]);

export const EvidenceCheckSchema = Schema.Struct({
  evidence: Schema.optionalKey(Schema.String),
  id: Schema.String,
  status: CheckStatusSchema,
});

export const FindingSchema = Schema.Struct({
  evidence: Schema.String,
  id: Schema.String,
  location: Schema.optionalKey(Schema.String),
  severity: SeveritySchema,
  summary: Schema.String,
});

export const AssumptionSchema = Schema.Struct({
  impact: UncertaintyLevelSchema,
  text: Schema.String,
  validation: Schema.optionalKey(Schema.String),
});

export const UncertaintySchema = Schema.Struct({
  basis: Schema.String,
  calibration: Schema.Literals(["uncalibrated", "calibrated"]),
  level: UncertaintyLevelSchema,
  probability: Schema.optionalKey(
    Schema.Number.check(Schema.isBetween({ maximum: 1, minimum: 0 })),
  ),
});

export const HumanReviewSchema = Schema.Struct({
  reasons: Schema.Array(Schema.String),
  required: Schema.Boolean,
});

export const ReportSchema = Schema.Struct({
  assumptions: Schema.Array(AssumptionSchema),
  checks: Schema.Array(EvidenceCheckSchema),
  findings: Schema.Array(FindingSchema),
  humanReview: HumanReviewSchema,
  metrics: Schema.Record(Schema.String, Schema.Number),
  openQuestions: Schema.Array(Schema.String),
  outcome: OutcomeSchema,
  recommendation: RecommendationSchema,
  schemaVersion: Schema.Literal(1),
  skill: Schema.String,
  skillVersion: Schema.String,
  subject: Schema.String,
  uncertainty: UncertaintySchema,
});

export type Report = typeof ReportSchema.Type;
