import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Schema } from "effect";

import {
  applyStageTransition,
  computeFollowUpState,
  deriveNextSkill,
  gateOwnerSkill,
  sdlcGates,
  type SdlcRecord,
  SdlcRecordSchema,
  sdlcStages,
} from "./sdlc-state";

const validTimestamp = "2026-12-30T12:00:00Z";

const rawRecord = (
  overrides: Record<string, unknown> = {},
): Record<string, unknown> => {
  const base: Record<string, unknown> = {
  approvals: {
    plan: {
      approvedAt: validTimestamp,
      approvedBy: "Chris",
      note: "ok",
    },
    release: {
      approvedAt: validTimestamp,
      approvedBy: "Chris",
    },
    spec: {
      approvedAt: validTimestamp,
      approvedBy: "Chris",
    },
  },
  blocked: { at: validTimestamp, reason: "waiting" },
  completedAt: validTimestamp,
  createdAt: validTimestamp,
  followUpDueAt: validTimestamp,
  gates: {
    followUp: { reportPath: "docs/reports/production-follow-up-x.report.json", reportSha256: "a".repeat(64) },
    implement: { reportPath: "docs/reports/implement-ticket-x.report.json", reportSha256: "a".repeat(64) },
    plan: {
      artifactPath: "docs/plans/2026-12-30-x.md",
      artifactSha256: "a".repeat(64),
      challengePath: "docs/reports/challenge-artifact-plan-2026-12-30-x-round-1.report.json",
      challengeSha256: "a".repeat(64),
      reportPath: "docs/reports/write-plan-2026-12-30-x.report.json",
      reportSha256: "a".repeat(64),
    },
    releaseCompletion: {
      preMergeVerifiedAt: validTimestamp,
      releaseCommit: "a".repeat(40),
      reportPath: "docs/reports/release-change-x.report.json",
      reportSha256: "a".repeat(64),
    },
    releaseReadiness: {
      reportPath: "docs/reports/challenge-artifact-release-ticket-71-round-1.report.json",
      reportSha256: "a".repeat(64),
    },
    review: { reportPath: "docs/reports/review-change-x-round-1.report.json", reportSha256: "a".repeat(64) },
    spec: {
      artifactPath: "docs/specs/2026-12-30-x.md",
      artifactSha256: "a".repeat(64),
      challengePath: "docs/reports/challenge-artifact-spec-2026-12-30-x-round-1.report.json",
      challengeSha256: "a".repeat(64),
      reportPath: "docs/reports/write-spec-2026-12-30-x.report.json",
      reportSha256: "a".repeat(64),
    },
    validate: { reportPath: "docs/reports/verify-change-x.report.json", reportSha256: "a".repeat(64) },
  },
  heads: {
    cleanup: "b".repeat(40),
    implemented: "1".repeat(40),
    reviewed: "2".repeat(40),
    validated: "3".repeat(40),
  },
  lastTransitionReason: "gap",
  schemaVersion: 1,
  stage: "follow-up",
  ticket: 71,
  title: "Title",
  updatedAt: validTimestamp,
  waivers: [
    {
      approvedAt: validTimestamp,
      approvedBy: "Chris",
      gate: "review",
      reason: "manual",
    },
  ],
  worktree: {
    branch: "feat/71",
    cleanup: "removed",
    path: ".worktrees/feat/71",
    status: "removed",
    updatedAt: validTimestamp,
  },
  };
  const merged: Record<string, unknown> = { ...base, ...overrides };
  for (const key of Object.keys(overrides)) {
    if (overrides[key] === undefined) delete merged[key];
  }
  return merged;
};

const decode = (raw: unknown) =>
  Schema.decodeUnknownEffect(SdlcRecordSchema)(raw);

const decodeRecord = (raw: unknown): Effect.Effect<SdlcRecord> =>
  decode(raw).pipe(
    Effect.map((record) => record),
    Effect.orDie,
  );

const expectDecodeFailure = (raw: unknown) =>
  Effect.gen(function* () {
    const exit = yield* Effect.exit(decode(raw));
    expect(Exit.isFailure(exit)).toBe(true);
  });

describe("sdlc state schema", () => {
  it.effect("decodes a valid record with all optional fields and statuses", () =>
    Effect.gen(function* () {
      const record = yield* decodeRecord(rawRecord());
      expect(record.ticket).toBe(71);
      expect(record.stage).toBe("follow-up");
      expect(record.heads.cleanup).toBe("b".repeat(40));
      yield* expectDecodeFailure(rawRecord({ schemaVersion: 2 }));
      yield* expectDecodeFailure(rawRecord({ stage: "unknown" }));
      yield* expectDecodeFailure(rawRecord({ ticket: 0 }));
      yield* expectDecodeFailure(
        rawRecord({
          waivers: [
            {
              approvedAt: validTimestamp,
              approvedBy: "Chris",
              gate: "release",
              reason: "manual",
            },
          ],
        }),
      );
      yield* expectDecodeFailure(
        rawRecord({
          worktree: {
            branch: "b",
            cleanup: "none",
            path: ".worktrees/b",
            status: "stuck",
            updatedAt: validTimestamp,
          },
        }),
      );
      yield* expectDecodeFailure(rawRecord({ worktree: undefined }));
      yield* expectDecodeFailure(rawRecord({ approvals: undefined }));
      yield* expectDecodeFailure(rawRecord({ waivers: undefined }));
      yield* expectDecodeFailure(
        rawRecord({
          approvals: {
            plan: { approvedAt: validTimestamp, approvedBy: "" },
          },
        }),
      );
      yield* expectDecodeFailure(
        rawRecord({
          waivers: [
            {
              approvedAt: validTimestamp,
              approvedBy: "Chris",
              gate: "plan",
              reason: "",
            },
          ],
        }),
      );
      yield* expectDecodeFailure(
        rawRecord({
          waivers: [
            {
              approvedAt: validTimestamp,
              approvedBy: "",
              gate: "plan",
              reason: "ok",
            },
          ],
        }),
      );
      yield* expectDecodeFailure(
        rawRecord({ blocked: { at: validTimestamp, reason: "" } }),
      );
    }),
  );

  it.effect("validates calendar timestamps everywhere", () =>
    Effect.gen(function* () {
      const badTimestamps = [
        "2026-12-30",
        "2026-12-30T00:00:00",
        "2026-13-40T00:00:00Z",
        "2026-02-30T00:00:00Z",
        "2026-04-31T00:00:00Z",
        "2026-12-30T24:00:00Z",
        "2026-12-30T00:00:00+25:00",
      ];
      for (const stamp of badTimestamps) {
        yield* expectDecodeFailure(rawRecord({ createdAt: stamp }));
        yield* expectDecodeFailure(rawRecord({ updatedAt: stamp }));
        yield* expectDecodeFailure(
          rawRecord({
            worktree: {
              branch: "b",
              cleanup: "none",
              path: ".worktrees/b",
              status: "active",
              updatedAt: stamp,
            },
          }),
        );
        yield* expectDecodeFailure(
          rawRecord({
            approvals: { plan: { approvedAt: stamp, approvedBy: "Chris" } },
          }),
        );
        yield* expectDecodeFailure(
          rawRecord({
            waivers: [
              {
                approvedAt: stamp,
                approvedBy: "Chris",
                gate: "plan",
                reason: "ok",
              },
            ],
          }),
        );
        yield* expectDecodeFailure(
          rawRecord({ blocked: { at: stamp, reason: "wait" } }),
        );
        yield* expectDecodeFailure(rawRecord({ followUpDueAt: stamp }));
        yield* expectDecodeFailure(
          rawRecord({
            gates: {
              releaseCompletion: {
                preMergeVerifiedAt: stamp,
                releaseCommit: "a".repeat(40),
                reportPath: "docs/reports/release-change-x.report.json",
                reportSha256: "a".repeat(64),
              },
            },
          }),
        );
        yield* expectDecodeFailure(rawRecord({ completedAt: stamp }));
      }
      yield* decodeRecord(
        rawRecord({
          completedAt: "2024-02-29T12:00:00Z",
          createdAt: "2026-12-30T01:02:03.500+02:00",
          followUpDueAt: "2024-02-29T12:00:00Z",
        }),
      );
    }),
  );
});

describe("stage transitions", () => {
  const recordAt = (
    stage: SdlcRecord["stage"],
  ): Effect.Effect<SdlcRecord> =>
    decodeRecord(
      rawRecord({
        blocked: undefined,
        completedAt: stage === "follow-up" ? validTimestamp : undefined,
        gates: {
          followUp: { reportPath: "docs/reports/production-follow-up-x.report.json", reportSha256: "a".repeat(64) },
          implement: { reportPath: "docs/reports/implement-ticket-x.report.json", reportSha256: "a".repeat(64) },
          plan: { artifactPath: "docs/plans/2026-12-30-x.md", artifactSha256: "a".repeat(64) },
          releaseCompletion: {
            preMergeVerifiedAt: validTimestamp,
            releaseCommit: "a".repeat(40),
            reportPath: "docs/reports/release-change-x.report.json",
            reportSha256: "a".repeat(64),
          },
          releaseReadiness: {
            reportPath: "docs/reports/challenge-artifact-release-ticket-71-round-1.report.json",
            reportSha256: "a".repeat(64),
          },
          review: { reportPath: "docs/reports/review-change-x-round-1.report.json", reportSha256: "a".repeat(64) },
          spec: { artifactPath: "docs/specs/2026-12-30-x.md", artifactSha256: "a".repeat(64) },
          validate: { reportPath: "docs/reports/verify-change-x.report.json", reportSha256: "a".repeat(64) },
        },
        lastTransitionReason: undefined,
        stage,
      }),
    );

  it.effect("allows forward edges one at a time and rejects skips", () =>
    Effect.gen(function* () {
      for (let index = 0; index < sdlcStages.length - 1; index += 1) {
        const current = sdlcStages[index] ?? "plan";
        const next = sdlcStages[index + 1] ?? "spec";
        const record = yield* recordAt(current);
        const result = applyStageTransition(record, next, undefined);
        expect(result.ok).toBe(true);
        expect(result.record?.stage).toBe(next);
        expect(result.record?.lastTransitionReason).toBeUndefined();
      }
      const plan = yield* recordAt("plan");
      const seededPlan = yield* decodeRecord(
        rawRecord({
          blocked: undefined,
          completedAt: undefined,
          lastTransitionReason: "previous reason",
          stage: "plan",
        }),
      );
      const forward = applyStageTransition(seededPlan, "spec", undefined);
      expect(forward.ok).toBe(true);
      expect(forward.record?.lastTransitionReason).toBeUndefined();
      const skip = applyStageTransition(plan, "implement", undefined);
      expect(skip.ok).toBe(false);
      expect(skip.error?.message).toContain("cannot skip stage");
    }),
  );

  it.effect("enforces backward clearing rules and allowed edges", () =>
    Effect.gen(function* () {
      for (const from of ["implement", "review", "validate"] as const) {
        const record = yield* recordAt(from);
        const result = applyStageTransition(record, "spec", "spec gap");
        expect(result.ok).toBe(true);
        const next = result.record;
        expect(next?.lastTransitionReason).toBe("spec gap");
        expect(next?.approvals.plan).toBeDefined();
        expect(next?.approvals.spec).toBeDefined();
        expect(next?.gates.plan).toBeDefined();
        expect(next?.gates.spec).toBeUndefined();
        expect(next?.gates.implement).toBeUndefined();
        expect(next?.gates.review).toBeUndefined();
        expect(next?.gates.validate).toBeUndefined();
        expect(next?.gates.releaseReadiness).toBeUndefined();
        expect(next?.gates.releaseCompletion).toBeUndefined();
        expect(next?.gates.followUp).toBeUndefined();
        expect(next?.heads).toEqual({});
        expect(next?.followUpDueAt).toBeUndefined();
        expect(next?.completedAt).toBeUndefined();
      }
      const validateRecord = yield* recordAt("validate");
      const validateToImplement = applyStageTransition(
        validateRecord,
        "implement",
        "validation failed",
      );
      expect(validateToImplement.ok).toBe(true);
      const implemented = validateToImplement.record;
      expect(implemented?.approvals.plan).toBeDefined();
      expect(implemented?.approvals.spec).toBeDefined();
      expect(implemented?.gates.plan).toBeDefined();
      expect(implemented?.gates.spec).toBeDefined();
      expect(implemented?.gates.implement).toBeUndefined();
      expect(implemented?.gates.review).toBeUndefined();
      expect(implemented?.gates.validate).toBeUndefined();
      expect(implemented?.gates.releaseReadiness).toBeUndefined();
      expect(implemented?.gates.releaseCompletion).toBeUndefined();
      expect(implemented?.gates.followUp).toBeUndefined();
      expect(implemented?.heads).toEqual({});
      expect(implemented?.followUpDueAt).toBeUndefined();
      expect(implemented?.completedAt).toBeUndefined();
      for (const from of ["spec", "implement", "review", "validate"] as const) {
        const record = yield* recordAt(from);
        const result = applyStageTransition(record, "plan", "scope change");
        expect(result.ok).toBe(true);
        expect(result.record?.approvals).toEqual({});
        expect(result.record?.gates).toEqual({});
        expect(result.record?.waivers).toEqual([]);
        expect(result.record?.heads).toEqual({});
        expect(result.record?.followUpDueAt).toBeUndefined();
        expect(result.record?.completedAt).toBeUndefined();
      }
      for (const [from, to] of [
        ["review", "implement"],
        ["validate", "review"],
        ["release", "plan"],
        ["release", "spec"],
        ["release", "implement"],
        ["release", "review"],
        ["release", "validate"],
        ["follow-up", "plan"],
        ["follow-up", "spec"],
        ["follow-up", "implement"],
        ["follow-up", "review"],
        ["follow-up", "validate"],
        ["follow-up", "release"],
      ] as const) {
        const record = yield* recordAt(from);
        const result = applyStageTransition(record, to, "reason");
        expect(result.ok).toBe(false);
        expect(result.error?.message).toBe(
          `cannot move backward from ${from} to ${to}`,
        );
      }
      const review = yield* recordAt("review");
      const noReason = applyStageTransition(review, "spec", undefined);
      expect(noReason.ok).toBe(false);
      expect(noReason.error?.message).toBe("reason is required");
    }),
  );
});

describe("next skill routing", () => {
  const allPass = sdlcGates.map((gate) => ({
    detail: `${gate} gate complete`,
    gate,
    status: "pass" as const,
  }));

  it.effect("covers absence, blocked, completed, gate failures, and stage rows", () =>
    Effect.gen(function* () {
      const issue = { labels: ["stage:spec"], state: "open" as const };
      expect(
        deriveNextSkill({
          gateStatuses: [],
          issue,
          record: null,
          stageLabels: ["stage:plan", "stage:spec"],
        }),
      ).toEqual({ nextReason: "legacy-missing-record", nextSkill: null });
      expect(
        deriveNextSkill({
          gateStatuses: [],
          issue: { labels: ["skill"], state: "open" },
          record: null,
          stageLabels: ["custom-stage"],
        }),
      ).toEqual({ nextReason: "backlog", nextSkill: null });
      expect(
        deriveNextSkill({
          gateStatuses: [],
          issue: { labels: ["custom-stage"], state: "open" },
          record: null,
          stageLabels: ["custom-stage"],
        }),
      ).toEqual({ nextReason: "legacy-missing-record", nextSkill: null });
      const record = yield* decodeRecord(rawRecord({ blocked: undefined }));
      expect(
        deriveNextSkill({
          gateStatuses: allPass,
          issue,
          record: { ...record, blocked: { at: validTimestamp, reason: "wait" } },
          stageLabels: [],
        }),
      ).toEqual({ nextReason: "blocked", nextSkill: null });
      expect(
        deriveNextSkill({
          gateStatuses: allPass,
          issue,
          record,
          stageLabels: [],
        }),
      ).toEqual({ nextReason: "completed", nextSkill: null });
      const noCompleteFollowUp = yield* decodeRecord(
        rawRecord({ blocked: undefined, completedAt: undefined, stage: "follow-up" }),
      );
      for (const gate of sdlcGates) {
        const statuses = allPass.map((item) =>
          item.gate === gate ? { ...item, status: "fail" as const } : item,
        );
        expect(
          deriveNextSkill({
            gateStatuses: statuses,
            issue,
            record: noCompleteFollowUp,
            stageLabels: [],
          }),
        ).toEqual({
          nextReason: `gate:${gate}`,
          nextSkill: gateOwnerSkill[gate],
        });
      }
      const stageExpectations: readonly (readonly [SdlcRecord["stage"], null | string, string])[] = [
        ["plan", "write-spec", "gate-complete:plan"],
        ["spec", "implement-ticket", "gate-complete:spec"],
        ["implement", "review-change", "gate-complete:implement"],
        ["review", "verify-change", "gate-complete:review"],
        ["validate", "release-change", "gate-complete:validate"],
        ["release", "release-change", "release-action"],
        ["follow-up", null, "completed"],
      ];
      for (const [stage, nextSkill, nextReason] of stageExpectations) {
        const stageRecord = yield* decodeRecord(
          rawRecord({
            blocked: undefined,
            completedAt: stage === "follow-up" ? validTimestamp : undefined,
            stage,
          }),
        );
        expect(
          deriveNextSkill({
            gateStatuses: allPass,
            issue,
            record: stageRecord,
            stageLabels: [],
          }),
        ).toEqual({ nextReason, nextSkill });
      }
      const followupRecord = yield* decodeRecord(
        rawRecord({ blocked: undefined, completedAt: undefined, stage: "follow-up" }),
      );
      expect(
        deriveNextSkill({
          gateStatuses: allPass.map((item) =>
            item.gate === "follow-up" ? { ...item, status: "fail" as const } : item,
          ),
          issue,
          record: followupRecord,
          stageLabels: [],
        }),
      ).toEqual({ nextReason: "gate:follow-up", nextSkill: "production-follow-up" });
    }),
  );
});

describe("follow-up state", () => {
  it("computes none, pending, due, overdue, and completed", () => {
    const now = "2026-12-31T00:00:00.000Z";
    expect(computeFollowUpState({ now })).toEqual({ dueAt: null, state: "none" });
    expect(
      computeFollowUpState({ dueAt: "2027-01-02T00:00:00.000Z", now }),
    ).toEqual({ dueAt: "2027-01-02T00:00:00.000Z", state: "pending" });
    expect(
      computeFollowUpState({ dueAt: "2027-01-01T00:00:00.000Z", now }),
    ).toEqual({ dueAt: "2027-01-01T00:00:00.000Z", state: "due" });
    expect(
      computeFollowUpState({ dueAt: "2026-12-30T00:00:00.000Z", now }),
    ).toEqual({ dueAt: "2026-12-30T00:00:00.000Z", state: "overdue" });
    expect(
      computeFollowUpState({
        completedAt: now,
        dueAt: "2026-12-30T00:00:00.000Z",
        now,
      }),
    ).toEqual({ dueAt: "2026-12-30T00:00:00.000Z", state: "completed" });
  });
});
