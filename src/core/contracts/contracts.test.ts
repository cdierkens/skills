import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import {
  ExperimentSchema,
  ReportSchema,
  ScenarioFileSchema,
} from "./index";

describe("ReportSchema", () => {
  it("accepts a valid report envelope", () => {
    const report = {
      schemaVersion: 1,
      skill: "review-change",
      skillVersion: "git:abc123",
      subject: "feature/login",
      outcome: "partial",
      recommendation: "revise",
      checks: [{ id: "tests", status: "fail", evidence: "pnpm test exited 1" }],
      findings: [
        {
          id: "F1",
          severity: "high",
          summary: "Cookie is missing Secure",
          evidence: "src/session.ts:42",
        },
      ],
      assumptions: [{ text: "Session is HTTPS only", impact: "medium" }],
      openQuestions: ["Should the cookie be SameSite=Strict?"],
      uncertainty: {
        level: "low",
        basis: "Failure reproduced locally",
        calibration: "uncalibrated",
      },
      humanReview: { required: true, reasons: ["high-severity finding"] },
      metrics: { "review.files_covered": 4 },
    };
    const decoded = Schema.decodeUnknownSync(ReportSchema)(report);
    expect(decoded.findings[0]?.severity).toBe("high");
  });

  it("rejects a probability outside zero to one", () => {
    const bad = {
      schemaVersion: 1,
      skill: "review-change",
      skillVersion: "git:abc123",
      subject: "feature/login",
      outcome: "pass",
      recommendation: "proceed",
      checks: [],
      findings: [],
      assumptions: [],
      openQuestions: [],
      uncertainty: {
        level: "high",
        basis: "No evidence",
        calibration: "calibrated",
        probability: 1.2,
      },
      humanReview: { required: false, reasons: [] },
      metrics: {},
    };
    expect(() => Schema.decodeUnknownSync(ReportSchema)(bad)).toThrow();
  });
});

describe("eval contracts", () => {
  it("accepts a scenario file and an experiment", () => {
    const scenarioFile = {
      schemaVersion: 1,
      skill: "write-skill",
      scenarios: [
        {
          id: "happy-path",
          skill: "write-skill",
          title: "Create a skill",
          prompt: "Turn this checklist into a skill.",
          rubric: [{ id: "placement", description: "Picks a bucket" }],
          tags: ["authoring"],
        },
      ],
    };
    expect(Schema.decodeUnknownSync(ScenarioFileSchema)(scenarioFile).scenarios).toHaveLength(1);

    const experiment = {
      schemaVersion: 1,
      id: "description-tuning-1",
      skill: "write-skill",
      description: "Check whether the new description triggers more often",
      primaryMetric: "trigger-rate",
      minDetectableEffect: 0.2,
      alpha: 0.05,
      targetPower: 0.8,
      plannedRepeats: 3,
      conditions: ["skill-off", "skill-on"],
      models: ["test-model"],
      harnesses: ["claude-code"],
      runs: [
        {
          scenarioId: "happy-path",
          condition: "skill-on",
          epoch: 1,
          model: "test-model",
          harness: "claude-code",
          score: 1,
        },
      ],
    };
    expect(Schema.decodeUnknownSync(ExperimentSchema)(experiment).runs).toHaveLength(1);
  });

  it("allows an empty rubric at schema level and rejects a missing rubric field", () => {
    const bad = {
      schemaVersion: 1,
      skill: "write-skill",
      scenarios: [
        {
          id: "broken",
          skill: "write-skill",
          title: "Broken",
          prompt: "Do a thing",
          rubric: [],
          tags: [],
        },
      ],
    };
    expect(Schema.decodeUnknownSync(ScenarioFileSchema)(bad).scenarios[0]?.rubric).toEqual([]);
    const missing = {
      schemaVersion: 1,
      skill: "write-skill",
      scenarios: [{ id: "missing", skill: "write-skill", title: "x", prompt: "y", tags: [] }],
    };
    expect(() => Schema.decodeUnknownSync(ScenarioFileSchema)(missing)).toThrow();
  });
});
