import { describe, expect, it } from "@effect/vitest";
import {
  aggregateByScenario,
  mean,
  normalQuantile,
  pairedComparison,
  planPairedSampleSize,
  sampleStandardDeviation,
} from "./stats";

describe("stats", () => {
  it("computes mean and sample standard deviation", () => {
    expect(mean([1, 2, 3])).toBe(2);
    expect(mean([])).toBe(0);
    expect(sampleStandardDeviation([2, 4])).toBeCloseTo(Math.SQRT2, 10);
    expect(sampleStandardDeviation([2])).toBe(0);
  });

  it("aggregates repeated epochs per scenario and condition", () => {
    const aggregated = aggregateByScenario([
      { scenarioId: "s1", condition: "on", value: 1 },
      { scenarioId: "s1", condition: "on", value: 3 },
      { scenarioId: "s1", condition: "off", value: 2 },
      { scenarioId: "s2", condition: "on", value: 0 },
      { scenarioId: "s2", condition: "off", value: 4 },
      { scenarioId: "s2", condition: "off", value: 4 },
    ]);
    expect(aggregated).toEqual([
      { scenarioId: "s1", condition: "off", n: 1, mean: 2 },
      { scenarioId: "s1", condition: "on", n: 2, mean: 2 },
      { scenarioId: "s2", condition: "off", n: 2, mean: 4 },
      { scenarioId: "s2", condition: "on", n: 1, mean: 0 },
    ]);
  });

  it("computes a paired comparison clustered by scenario", () => {
    const result = pairedComparison(
      [
        { scenarioId: "s1", condition: "on", value: 1 },
        { scenarioId: "s1", condition: "on", value: 3 },
        { scenarioId: "s1", condition: "off", value: 0 },
        { scenarioId: "s1", condition: "off", value: 0 },
        { scenarioId: "s2", condition: "on", value: 4 },
        { scenarioId: "s2", condition: "on", value: 4 },
        { scenarioId: "s2", condition: "off", value: 0 },
        { scenarioId: "s2", condition: "off", value: 0 },
      ],
      "on",
      "off",
    );
    expect(result.n).toBe(2);
    expect(result.differences).toEqual([2, 4]);
    expect(result.meanDifference).toBe(3);
    expect(result.standardDeviation).toBeCloseTo(Math.SQRT2, 10);
    expect(result.standardError).toBeCloseTo(1, 10);
    expect(result.confidenceInterval.lower).toBeCloseTo(1.04, 10);
    expect(result.confidenceInterval.upper).toBeCloseTo(4.96, 10);
  });

  it("throws when no scenario has both conditions", () => {
    expect(() =>
      pairedComparison([{ scenarioId: "s1", condition: "on", value: 1 }], "on", "off"),
    ).toThrow(/No scenarios/);
  });

  it("computes normal quantiles", () => {
    expect(normalQuantile(0.5)).toBeCloseTo(0, 8);
    expect(normalQuantile(0.975)).toBeCloseTo(1.959964, 5);
    expect(normalQuantile(0.8)).toBeCloseTo(0.841621, 5);
    expect(normalQuantile(0.025)).toBeCloseTo(-1.959964, 5);
  });

  it("plans a paired sample size", () => {
    const plan = planPairedSampleSize({
      alpha: 0.05,
      power: 0.8,
      effect: 1,
      standardDeviation: 1,
    });
    expect(plan.requiredScenarios).toBe(8);
    expect(plan.zAlpha).toBeCloseTo(1.959964, 5);
    expect(plan.zPower).toBeCloseTo(0.841621, 5);
    expect(
      planPairedSampleSize({ alpha: 0.05, power: 0.8, effect: 0.5, standardDeviation: 1 })
        .requiredScenarios,
    ).toBe(32);
  });
});
