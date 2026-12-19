import { Schema } from "effect";

export const UncertaintyLevelSchema = Schema.Literals(["low", "medium", "high"]);
export const CheckStatusSchema = Schema.Literals(["pass", "fail", "not_run"]);
export const OutcomeSchema = Schema.Literals(["pass", "fail", "partial", "blocked"]);
export const RecommendationSchema = Schema.Literals(["proceed", "revise", "escalate"]);
export const SeveritySchema = Schema.Literals(["low", "medium", "high", "critical"]);

export const EvidenceCheckSchema = Schema.Struct({
  id: Schema.String,
  status: CheckStatusSchema,
  evidence: Schema.optionalKey(Schema.String),
});

export const FindingSchema = Schema.Struct({
  id: Schema.String,
  severity: SeveritySchema,
  summary: Schema.String,
  evidence: Schema.String,
  location: Schema.optionalKey(Schema.String),
});

export const AssumptionSchema = Schema.Struct({
  text: Schema.String,
  impact: UncertaintyLevelSchema,
  validation: Schema.optionalKey(Schema.String),
});

export const UncertaintySchema = Schema.Struct({
  level: UncertaintyLevelSchema,
  basis: Schema.String,
  calibration: Schema.Literals(["uncalibrated", "calibrated"]),
  probability: Schema.optionalKey(
    Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: 1 })),
  ),
});

export const HumanReviewSchema = Schema.Struct({
  required: Schema.Boolean,
  reasons: Schema.Array(Schema.String),
});

export const ReportSchema = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  skill: Schema.String,
  skillVersion: Schema.String,
  subject: Schema.String,
  outcome: OutcomeSchema,
  recommendation: RecommendationSchema,
  checks: Schema.Array(EvidenceCheckSchema),
  findings: Schema.Array(FindingSchema),
  assumptions: Schema.Array(AssumptionSchema),
  openQuestions: Schema.Array(Schema.String),
  uncertainty: UncertaintySchema,
  humanReview: HumanReviewSchema,
  metrics: Schema.Record(Schema.String, Schema.Number),
});

export type Report = typeof ReportSchema.Type;
