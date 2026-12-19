import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { ExperimentSchema, ReportSchema, ScenarioFileSchema } from "./index";

describe("ReportSchema", () => {
  it.effect("accepts a valid report envelope", () =>
    Effect.gen(function* () {
      const report = {
        assumptions: [{ impact: "medium", text: "Session is HTTPS only" }],
        checks: [{ evidence: "pnpm test exited 1", id: "tests", status: "fail" }],
        findings: [
          {
            evidence: "src/session.ts:42",
            id: "F1",
            severity: "high",
            summary: "Cookie is missing Secure",
          },
        ],
        humanReview: { reasons: ["high-severity finding"], required: true },
        metrics: { "review.files_covered": 4 },
        openQuestions: ["Should the cookie be SameSite=Strict?"],
        outcome: "partial",
        recommendation: "revise",
        schemaVersion: 1,
        skill: "review-change",
        skillVersion: "git:abc123",
        subject: "feature/login",
        uncertainty: {
          basis: "Failure reproduced locally",
          calibration: "uncalibrated",
          level: "low",
        },
      };
      const decoded = yield* Schema.decodeUnknownEffect(ReportSchema)(report);
      expect(decoded.findings[0]?.severity).toBe("high");
    }),
  );

  it.effect("rejects a probability outside zero to one", () =>
    Effect.gen(function* () {
      const bad = {
        assumptions: [],
        checks: [],
        findings: [],
        humanReview: { reasons: [], required: false },
        metrics: {},
        openQuestions: [],
        outcome: "pass",
        recommendation: "proceed",
        schemaVersion: 1,
        skill: "review-change",
        skillVersion: "git:abc123",
        subject: "feature/login",
        uncertainty: {
          basis: "No evidence",
          calibration: "calibrated",
          level: "high",
          probability: 1.2,
        },
      };
      const error = yield* Effect.flip(
        Schema.decodeUnknownEffect(ReportSchema)(bad),
      );
      expect(error).toBeDefined();
    }),
  );
});

describe("eval contracts", () => {
  it.effect("accepts a scenario file and an experiment", () =>
    Effect.gen(function* () {
      const scenarioFile = {
        scenarios: [
          {
            id: "happy-path",
            prompt: "Turn this checklist into a skill.",
            rubric: [{ description: "Picks a bucket", id: "placement" }],
            skill: "write-skill",
            tags: ["authoring"],
            title: "Create a skill",
          },
        ],
        schemaVersion: 1,
        skill: "write-skill",
      };
      const decodedScenarios = yield* Schema.decodeUnknownEffect(
        ScenarioFileSchema,
      )(scenarioFile);
      expect(decodedScenarios.scenarios).toHaveLength(1);

      const experiment = {
        alpha: 0.05,
        conditions: ["skill-off", "skill-on"],
        description: "Check whether the new description triggers more often",
        harnesses: ["claude-code"],
        id: "description-tuning-1",
        minDetectableEffect: 0.2,
        models: ["test-model"],
        plannedRepeats: 3,
        primaryMetric: "trigger-rate",
        runs: [
          {
            condition: "skill-on",
            epoch: 1,
            harness: "claude-code",
            model: "test-model",
            scenarioId: "happy-path",
            score: 1,
          },
        ],
        schemaVersion: 1,
        skill: "write-skill",
        targetPower: 0.8,
      };
      const decodedExperiment = yield* Schema.decodeUnknownEffect(
        ExperimentSchema,
      )(experiment);
      expect(decodedExperiment.runs).toHaveLength(1);
    }),
  );

  it.effect("allows an empty rubric at schema level and rejects a missing rubric field", () =>
    Effect.gen(function* () {
      const emptyRubric = {
        scenarios: [
          {
            id: "broken",
            prompt: "Do a thing",
            rubric: [],
            skill: "write-skill",
            tags: [],
            title: "Broken",
          },
        ],
        schemaVersion: 1,
        skill: "write-skill",
      };
      const decoded = yield* Schema.decodeUnknownEffect(ScenarioFileSchema)(
        emptyRubric,
      );
      expect(decoded.scenarios[0]?.rubric).toEqual([]);

      const missing = {
        scenarios: [
          { id: "missing", prompt: "y", skill: "write-skill", tags: [], title: "x" },
        ],
        schemaVersion: 1,
        skill: "write-skill",
      };
      const error = yield* Effect.flip(
        Schema.decodeUnknownEffect(ScenarioFileSchema)(missing),
      );
      expect(error).toBeDefined();
    }),
  );
});
