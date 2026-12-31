import { Schema } from "effect";

import { SdlcStateError } from "./errors";

const ISO_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|([+-])(\d{2}):(\d{2}))$/;

const daysInMonth = (year: number, month: number): number => {
  if (month === 2) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return leap ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  return 31;
};

export const isIsoTimestamp = (value: string): boolean => {
  const match = ISO_PATTERN.exec(value);
  if (match === null) return false;
  const year = Number.parseInt(match[1] ?? "", 10);
  const month = Number.parseInt(match[2] ?? "", 10);
  const day = Number.parseInt(match[3] ?? "", 10);
  const hour = Number.parseInt(match[4] ?? "", 10);
  const minute = Number.parseInt(match[5] ?? "", 10);
  const second = Number.parseInt(match[6] ?? "", 10);
  if (![year, month, day, hour, minute, second].every(Number.isFinite)) {
    return false;
  }
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > daysInMonth(year, month)) return false;
  if (hour > 23 || minute > 59 || second > 59) return false;
  if (match[7] !== undefined) {
    const offsetHour = Number.parseInt(match[8] ?? "", 10);
    const offsetMinute = Number.parseInt(match[9] ?? "", 10);
    if (offsetHour > 23 || offsetMinute > 59) return false;
  }
  return Number.isFinite(Date.parse(value));
};

export const IsoTimestampSchema = Schema.String.check(
  Schema.isPattern(ISO_PATTERN),
).pipe(
  Schema.refine((value: string): value is string => isIsoTimestamp(value), {
    message: "invalid ISO-8601 timestamp",
  }),
);

const NonEmptyString = Schema.String.check(Schema.isMinLength(1));
const ShaSchema = Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/));

export const SdlcStageSchema = Schema.Literals([
  "plan",
  "spec",
  "implement",
  "review",
  "validate",
  "release",
  "follow-up",
]);

export const SdlcGateSchema = Schema.Literals([
  "plan",
  "spec",
  "implement",
  "review",
  "validate",
  "release-readiness",
  "release-completion",
  "follow-up",
]);

export const SdlcWaiverGateSchema = Schema.Literals([
  "plan",
  "spec",
  "implement",
  "review",
  "validate",
  "release-readiness",
]);

export const SdlcApprovalGateSchema = Schema.Literals(["plan", "spec", "release"]);

export const SdlcWorktreeStatusSchema = Schema.Literals([
  "active",
  "cleanup-pending",
  "removed",
]);

export const SdlcWorktreeSchema = Schema.Struct({
  branch: NonEmptyString,
  cleanup: NonEmptyString,
  path: NonEmptyString,
  status: SdlcWorktreeStatusSchema,
  updatedAt: IsoTimestampSchema,
});

export const SdlcApprovalSchema = Schema.Struct({
  approvedAt: IsoTimestampSchema,
  approvedBy: NonEmptyString,
  note: Schema.optionalKey(Schema.String),
});

export const SdlcWaiverSchema = Schema.Struct({
  approvedAt: IsoTimestampSchema,
  approvedBy: NonEmptyString,
  gate: SdlcWaiverGateSchema,
  reason: NonEmptyString,
});

export const SdlcBlockedSchema = Schema.Struct({
  at: IsoTimestampSchema,
  reason: NonEmptyString,
});

export const SdlcArtifactGateSchema = Schema.Struct({
  artifactPath: NonEmptyString,
  artifactSha256: NonEmptyString,
  challengePath: Schema.optionalKey(NonEmptyString),
  challengeSha256: Schema.optionalKey(NonEmptyString),
  reportPath: Schema.optionalKey(NonEmptyString),
  reportSha256: Schema.optionalKey(NonEmptyString),
});

export const SdlcReportGateSchema = Schema.Struct({
  reportPath: NonEmptyString,
  reportSha256: NonEmptyString,
});

export const SdlcReleaseCompletionGateSchema = Schema.Struct({
  preMergeVerifiedAt: Schema.optionalKey(IsoTimestampSchema),
  releaseCommit: NonEmptyString,
  reportPath: NonEmptyString,
  reportSha256: NonEmptyString,
});

export const SdlcHeadsSchema = Schema.Struct({
  cleanup: Schema.optionalKey(ShaSchema),
  implemented: Schema.optionalKey(ShaSchema),
  reviewed: Schema.optionalKey(ShaSchema),
  validated: Schema.optionalKey(ShaSchema),
});

export const SdlcApprovalsSchema = Schema.Struct({
  plan: Schema.optionalKey(SdlcApprovalSchema),
  release: Schema.optionalKey(SdlcApprovalSchema),
  spec: Schema.optionalKey(SdlcApprovalSchema),
});

export const SdlcGatesSchema = Schema.Struct({
  followUp: Schema.optionalKey(SdlcReportGateSchema),
  implement: Schema.optionalKey(SdlcReportGateSchema),
  plan: Schema.optionalKey(SdlcArtifactGateSchema),
  releaseCompletion: Schema.optionalKey(SdlcReleaseCompletionGateSchema),
  releaseReadiness: Schema.optionalKey(SdlcReportGateSchema),
  review: Schema.optionalKey(SdlcReportGateSchema),
  spec: Schema.optionalKey(SdlcArtifactGateSchema),
  validate: Schema.optionalKey(SdlcReportGateSchema),
});

export const SdlcRecordSchema = Schema.Struct({
  approvals: SdlcApprovalsSchema,
  blocked: Schema.optionalKey(SdlcBlockedSchema),
  completedAt: Schema.optionalKey(IsoTimestampSchema),
  createdAt: IsoTimestampSchema,
  followUpDueAt: Schema.optionalKey(IsoTimestampSchema),
  gates: SdlcGatesSchema,
  heads: SdlcHeadsSchema,
  lastTransitionReason: Schema.optionalKey(Schema.String),
  schemaVersion: Schema.Literal(1),
  stage: SdlcStageSchema,
  ticket: Schema.Number.check(Schema.isInt(), Schema.isGreaterThan(0)),
  title: Schema.optionalKey(Schema.String),
  updatedAt: IsoTimestampSchema,
  waivers: Schema.Array(SdlcWaiverSchema),
  worktree: SdlcWorktreeSchema,
});

export const SdlcWarningSchema = Schema.Struct({
  kind: Schema.Literals(["legacy-ticket", "stale-worktree"]),
  message: Schema.String,
  path: Schema.optionalKey(Schema.String),
  ticket: Schema.optionalKey(Schema.Number),
});

export const SdlcGateStatusSchema = Schema.Literals([
  "pass",
  "fail",
  "missing",
  "waived",
]);

export const SdlcFollowUpStateSchema = Schema.Literals([
  "none",
  "pending",
  "due",
  "overdue",
  "completed",
]);

export const SdlcGateStatusJsonSchema = Schema.Struct({
  detail: Schema.String,
  gate: SdlcGateSchema,
  status: SdlcGateStatusSchema,
});

export const SdlcFollowUpSchema = Schema.Struct({
  dueAt: Schema.NullOr(Schema.String),
  state: SdlcFollowUpStateSchema,
});

const SdlcArtifactRefSchema = Schema.Struct({
  path: Schema.String,
  sha256: Schema.String,
});

const SdlcWorktreeRefSchema = Schema.Struct({
  branch: Schema.String,
  cleanup: Schema.String,
  path: Schema.String,
  status: SdlcWorktreeStatusSchema,
});

const SdlcHeadsJsonSchema = Schema.Struct({
  cleanup: Schema.NullOr(Schema.String),
  implemented: Schema.NullOr(Schema.String),
  reviewed: Schema.NullOr(Schema.String),
  validated: Schema.NullOr(Schema.String),
});

const SdlcArtifactsJsonSchema = Schema.Struct({
  plan: Schema.NullOr(SdlcArtifactRefSchema),
  spec: Schema.NullOr(SdlcArtifactRefSchema),
});

const SdlcApprovalsJsonSchema = Schema.Struct({
  plan: Schema.NullOr(SdlcApprovalSchema),
  release: Schema.NullOr(SdlcApprovalSchema),
  spec: Schema.NullOr(SdlcApprovalSchema),
});

const SdlcStatusFields = {
  approvals: SdlcApprovalsJsonSchema,
  artifacts: SdlcArtifactsJsonSchema,
  blocked: Schema.NullOr(
    Schema.Struct({ at: Schema.String, reason: Schema.String }),
  ),
  followUp: SdlcFollowUpSchema,
  gates: Schema.Array(SdlcGateStatusJsonSchema),
  hasRecord: Schema.Boolean,
  heads: SdlcHeadsJsonSchema,
  issueState: Schema.NullOr(Schema.Literals(["open", "closed"])),
  nextReason: Schema.String,
  nextSkill: Schema.NullOr(Schema.String),
  schemaVersion: Schema.Literal(1),
  stage: Schema.NullOr(SdlcStageSchema),
  ticket: Schema.NullOr(Schema.Number),
  title: Schema.NullOr(Schema.String),
  waivers: Schema.Array(SdlcWaiverSchema),
  warnings: Schema.Array(SdlcWarningSchema),
  worktree: Schema.NullOr(SdlcWorktreeRefSchema),
};

export const SdlcStatusJsonSchema = Schema.Struct(SdlcStatusFields);

export const SdlcStatusAllJsonSchema = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  tickets: Schema.Array(SdlcStatusJsonSchema),
  worktreeWarnings: Schema.Array(SdlcWarningSchema),
});

export const SdlcCheckFailureSchema = Schema.Struct({
  gate: Schema.Literals([
    "plan",
    "spec",
    "implement",
    "review",
    "validate",
    "release-readiness",
    "release-completion",
    "follow-up",
    "record",
    "labels",
    "head",
    "ticket-ref",
  ]),
  message: Schema.String,
  remediation: Schema.String,
});

export const SdlcCheckPrSchema = Schema.Struct({
  headRefOid: Schema.String,
  labels: Schema.Array(Schema.String),
  noTicket: Schema.Boolean,
  number: Schema.Number,
  ticket: Schema.optionalKey(Schema.Number),
});

export const SdlcCheckJsonSchema = Schema.Struct({
  ...SdlcStatusFields,
  failures: Schema.Array(SdlcCheckFailureSchema),
  ok: Schema.Boolean,
  pr: Schema.optionalKey(SdlcCheckPrSchema),
});

export type SdlcApproval = typeof SdlcApprovalSchema.Type;
export type SdlcApprovalGate = typeof SdlcApprovalGateSchema.Type;
export type SdlcArtifactGate = typeof SdlcArtifactGateSchema.Type;
export type SdlcBlocked = typeof SdlcBlockedSchema.Type;
export type SdlcCheckFailure = typeof SdlcCheckFailureSchema.Type;
export type SdlcCheckJson = typeof SdlcCheckJsonSchema.Type;
export type SdlcCheckPr = typeof SdlcCheckPrSchema.Type;
export type SdlcFollowUp = typeof SdlcFollowUpSchema.Type;
export type SdlcGate = typeof SdlcGateSchema.Type;
export type SdlcGateStatus = typeof SdlcGateStatusSchema.Type;
export type SdlcGateStatusJson = typeof SdlcGateStatusJsonSchema.Type;
export type SdlcRecord = typeof SdlcRecordSchema.Type;
export type SdlcReleaseCompletionGate = typeof SdlcReleaseCompletionGateSchema.Type;
export type SdlcReportGate = typeof SdlcReportGateSchema.Type;
export type SdlcStage = typeof SdlcStageSchema.Type;
export type SdlcStatusAllJson = typeof SdlcStatusAllJsonSchema.Type;
export type SdlcStatusJson = typeof SdlcStatusJsonSchema.Type;
export type SdlcWaiver = typeof SdlcWaiverSchema.Type;
export type SdlcWaiverGate = typeof SdlcWaiverGateSchema.Type;
export type SdlcWarning = typeof SdlcWarningSchema.Type;
export type SdlcWorktree = typeof SdlcWorktreeSchema.Type;

export const sdlcStages = [
  "plan",
  "spec",
  "implement",
  "review",
  "validate",
  "release",
  "follow-up",
] as const;

export const sdlcGates = [
  "plan",
  "spec",
  "implement",
  "review",
  "validate",
  "release-readiness",
  "release-completion",
  "follow-up",
] as const;

export const waivableGates = [
  "plan",
  "spec",
  "implement",
  "review",
  "validate",
  "release-readiness",
] as const;

export const approvalGates = ["plan", "spec", "release"] as const;

export const gateOwnerSkill: Readonly<Record<SdlcGate, string>> = {
  "follow-up": "production-follow-up",
  implement: "implement-ticket",
  plan: "write-plan",
  "release-completion": "release-change",
  "release-readiness": "release-change",
  review: "review-change",
  spec: "write-spec",
  validate: "verify-change",
};

export const gatesThroughStage: Readonly<Record<SdlcStage, readonly SdlcGate[]>> = {
  "follow-up": [
    "plan",
    "spec",
    "implement",
    "review",
    "validate",
    "release-readiness",
    "release-completion",
    "follow-up",
  ],
  implement: ["plan", "spec", "implement"],
  plan: ["plan"],
  release: [
    "plan",
    "spec",
    "implement",
    "review",
    "validate",
    "release-readiness",
  ],
  review: ["plan", "spec", "implement", "review"],
  spec: ["plan", "spec"],
  validate: ["plan", "spec", "implement", "review", "validate"],
};

export const prGates = [
  "plan",
  "spec",
  "implement",
  "review",
  "validate",
  "release-readiness",
] as const;

export const sdlcStageIndex = (stage: SdlcStage): number =>
  sdlcStages.indexOf(stage);

export const nextStage = (stage: SdlcStage): null | SdlcStage => {
  const index = sdlcStageIndex(stage);
  return sdlcStages[index + 1] ?? null;
};

export interface StageTransitionResult {
  readonly error?: SdlcStateError;
  readonly ok: boolean;
  readonly record?: SdlcRecord;
}

const allowedBackwardEdges: ReadonlySet<string> = new Set([
  "implement->plan",
  "implement->spec",
  "review->plan",
  "review->spec",
  "spec->plan",
  "validate->implement",
  "validate->plan",
  "validate->spec",
]);

const baseRecord = (record: SdlcRecord) => ({
  createdAt: record.createdAt,
  ...(record.title !== undefined ? { title: record.title } : {}),
  schemaVersion: record.schemaVersion,
  ticket: record.ticket,
  updatedAt: record.updatedAt,
  worktree: record.worktree,
});

const keepPlanGates = (gates: SdlcRecord["gates"]): SdlcRecord["gates"] =>
  gates.plan !== undefined ? { plan: gates.plan } : {};

const keepPlanAndSpecGates = (
  gates: SdlcRecord["gates"],
): SdlcRecord["gates"] => ({
  ...(gates.plan !== undefined ? { plan: gates.plan } : {}),
  ...(gates.spec !== undefined ? { spec: gates.spec } : {}),
});

export const applyStageTransition = (
  record: SdlcRecord,
  targetStage: SdlcStage,
  reason: string | undefined,
): StageTransitionResult => {
  if (targetStage === record.stage) {
    return { ok: true, record };
  }
  const currentIndex = sdlcStageIndex(record.stage);
  const targetIndex = sdlcStageIndex(targetStage);
  if (targetIndex === currentIndex + 1) {
    const next: SdlcRecord = {
      ...baseRecord(record),
      approvals: record.approvals,
      gates: record.gates,
      heads: record.heads,
      ...(record.blocked !== undefined ? { blocked: record.blocked } : {}),
      ...(record.completedAt !== undefined
        ? { completedAt: record.completedAt }
        : {}),
      ...(record.followUpDueAt !== undefined
        ? { followUpDueAt: record.followUpDueAt }
        : {}),
      stage: targetStage,
      waivers: record.waivers,
    };
    return { ok: true, record: next };
  }
  if (targetIndex > currentIndex + 1) {
    return {
      error: new SdlcStateError({
        message: "cannot skip stage",
        remediation: "advance one stage at a time",
      }),
      ok: false,
    };
  }
  const edge = `${record.stage}->${targetStage}`;
  if (!allowedBackwardEdges.has(edge)) {
    return {
      error: new SdlcStateError({
        message: `cannot move backward from ${record.stage} to ${targetStage}`,
        remediation: "use an allowed backward edge or return to planning",
      }),
      ok: false,
    };
  }
  if (reason === undefined || reason.trim().length === 0) {
    return {
      error: new SdlcStateError({
        message: "reason is required",
        remediation: 'pass --reason "<explanation>" for a backward stage transition',
      }),
      ok: false,
    };
  }
  const blockedPart =
    record.blocked !== undefined ? { blocked: record.blocked } : {};
  if (targetStage === "plan") {
    return {
      ok: true,
      record: {
        ...baseRecord(record),
        ...blockedPart,
        approvals: {},
        gates: {},
        heads: {},
        lastTransitionReason: reason,
        stage: targetStage,
        waivers: [],
      },
    };
  }
  if (targetStage === "spec") {
    return {
      ok: true,
      record: {
        ...baseRecord(record),
        ...blockedPart,
        approvals: record.approvals,
        gates: keepPlanGates(record.gates),
        heads: {},
        lastTransitionReason: reason,
        stage: targetStage,
        waivers: record.waivers,
      },
    };
  }
  return {
    ok: true,
    record: {
      ...baseRecord(record),
      ...blockedPart,
      approvals: record.approvals,
      gates: keepPlanAndSpecGates(record.gates),
      heads: {},
      lastTransitionReason: reason,
      stage: targetStage,
      waivers: record.waivers,
    },
  };
};

export interface NextSkillInput {
  readonly gateStatuses: readonly {
    readonly gate: SdlcGate;
    readonly status: SdlcGateStatus;
  }[];
  readonly issue: { readonly labels: readonly string[]; readonly state: "closed" | "open"; };
  readonly record: null | SdlcRecord;
  readonly stageLabels: readonly string[];
}

export interface NextSkillResult {
  readonly nextReason: string;
  readonly nextSkill: null | string;
}

export const deriveNextSkill = (input: NextSkillInput): NextSkillResult => {
  const { gateStatuses, issue, record, stageLabels } = input;
  if (record === null) {
    const labels = new Set(stageLabels.map((label) => label.toLowerCase()));
    const staged =
      issue.state === "open" &&
      issue.labels.some((label) => labels.has(label.toLowerCase()));
    return {
      nextReason: staged ? "legacy-missing-record" : "backlog",
      nextSkill: null,
    };
  }
  if (record.blocked !== undefined) {
    return { nextReason: "blocked", nextSkill: null };
  }
  if (record.stage === "follow-up" && record.completedAt !== undefined) {
    return { nextReason: "completed", nextSkill: null };
  }
  const through = gatesThroughStage[record.stage];
  for (const gate of through) {
    const status = gateStatuses.find((item) => item.gate === gate)?.status;
    if (status !== "pass" && status !== "waived") {
      return {
        nextReason: `gate:${gate}`,
        nextSkill: gateOwnerSkill[gate],
      };
    }
  }
  switch (record.stage) {
    case "follow-up":
      return { nextReason: "gate:follow-up", nextSkill: "production-follow-up" };
    case "implement":
      return { nextReason: "gate-complete:implement", nextSkill: "review-change" };
    case "plan":
      return { nextReason: "gate-complete:plan", nextSkill: "write-spec" };
    case "release":
      return { nextReason: "release-action", nextSkill: "release-change" };
    case "review":
      return { nextReason: "gate-complete:review", nextSkill: "verify-change" };
    case "spec":
      return { nextReason: "gate-complete:spec", nextSkill: "implement-ticket" };
    case "validate":
      return { nextReason: "gate-complete:validate", nextSkill: "release-change" };
  }
};

export const computeFollowUpState = (input: {
  readonly completedAt?: string;
  readonly dueAt?: string;
  readonly now: string;
}): SdlcFollowUp => {
  const dueAt = input.dueAt ?? null;
  if (input.completedAt !== undefined) {
    return { dueAt, state: "completed" };
  }
  if (input.dueAt === undefined) {
    return { dueAt, state: "none" };
  }
  const dueMillis = Date.parse(input.dueAt);
  const nowMillis = Date.parse(input.now);
  if (nowMillis > dueMillis) return { dueAt, state: "overdue" };
  if (dueMillis <= nowMillis + 24 * 60 * 60 * 1000) {
    return { dueAt, state: "due" };
  }
  return { dueAt, state: "pending" };
};
